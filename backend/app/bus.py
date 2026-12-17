"""MQTT transport with local-first broker fallback.

The proposal says: Mosquitto on localhost if the lab network is down, HiveMQ
public otherwise. We therefore probe the broker list in order on every
(re)connect attempt -- a raw TCP probe first, because paho's own connect can
block for its full socket timeout on a dead host and we want a fast, clean
fallback.

All paho callbacks run on the client's network thread. The ingest callback must
therefore be thread-safe; the store is locked and the WebSocket broadcast is
marshalled onto the event loop by the caller.
"""

from __future__ import annotations

import json
import logging
import socket
import threading
import time
from typing import Any, Callable

import paho.mqtt.client as mqtt

from .config import Broker, MqttConfig

log = logging.getLogger("solarsync.bus")

TelemetryHandler = Callable[[dict[str, Any]], None]


class Bus:
    def __init__(self, cfg: MqttConfig, on_telemetry: TelemetryHandler) -> None:
        self.cfg = cfg
        self._on_telemetry = on_telemetry
        self._client: mqtt.Client | None = None
        self._thread: threading.Thread | None = None
        self._stop = threading.Event()
        self._lock = threading.Lock()

        self.connected = False
        self.broker_name: str | None = None
        self.broker_host: str | None = None
        self.last_error: str | None = None
        self.last_message_ts: int | None = None
        self.messages_in = 0
        self.commands_out = 0

    # ------------------------------------------------------------------ public
    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._thread = threading.Thread(target=self._run, name="mqtt-bus", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        if self._client is not None:
            try:
                self._client.disconnect()
            except Exception:  # noqa: BLE001 - shutdown best effort
                pass
            try:
                self._client.loop_stop()
            except Exception:  # noqa: BLE001
                pass

    def publish_command(self, relay: int, state: bool) -> bool:
        """Publish a relay command. Returns False if the broker is down."""
        payload = json.dumps({"relay": int(relay), "state": bool(state)})
        with self._lock:
            client = self._client
            ok = self.connected and client is not None
        if not ok or client is None:
            self.last_error = "command dropped: no broker connection"
            log.warning("command dropped, broker not connected: %s", payload)
            return False
        info = client.publish(self.cfg.command_topic, payload, qos=0, retain=False)
        self.commands_out += 1
        return info.rc == mqtt.MQTT_ERR_SUCCESS

    def status(self) -> dict[str, Any]:
        return {
            "connected": self.connected,
            "broker": self.broker_name,
            "host": self.broker_host,
            "telemetry_topic": self.cfg.telemetry_topic,
            "command_topic": self.cfg.command_topic,
            "messages_in": self.messages_in,
            "commands_out": self.commands_out,
            "last_message_ts": self.last_message_ts,
            "last_error": self.last_error,
            "candidates": [f"{b.name}@{b.host}:{b.port}" for b in self.cfg.brokers],
        }

    # ------------------------------------------------------------------ worker
    def _run(self) -> None:
        while not self._stop.is_set():
            broker = self._first_reachable()
            if broker is None:
                self.connected = False
                self.broker_name = None
                self.last_error = "no broker reachable"
                log.warning("no broker reachable, retrying in %.0fs", self.cfg.retry_s)
                self._stop.wait(self.cfg.retry_s)
                continue

            try:
                self._connect(broker)
                self.connected = True
                self.broker_name = broker.name
                self.broker_host = f"{broker.host}:{broker.port}"
                self.last_error = None
                log.info("connected to %s (%s:%s)", broker.name, broker.host, broker.port)
            except Exception as exc:  # noqa: BLE001 - any connect failure falls through
                self.connected = False
                self.last_error = f"{broker.name}: {exc}"
                log.warning("connect to %s failed: %s", broker.name, exc)
                self._stop.wait(self.cfg.retry_s)
                continue

            # Block until the client drops or we are asked to stop.
            while not self._stop.is_set() and self.connected:
                time.sleep(0.5)
            if self._client is not None:
                try:
                    self._client.loop_stop()
                    self._client.disconnect()
                except Exception:  # noqa: BLE001
                    pass
                self._client = None
            if not self._stop.is_set():
                log.info("broker link lost, reconnecting")
                self._stop.wait(1.0)

    def _first_reachable(self) -> Broker | None:
        for broker in self.cfg.brokers:
            if _probe(broker.host, broker.port, self.cfg.connect_timeout_s):
                return broker
            log.debug("probe failed: %s:%s", broker.host, broker.port)
        return None

    def _connect(self, broker: Broker) -> None:
        client = mqtt.Client(
            callback_api_version=mqtt.CallbackAPIVersion.VERSION2,
            client_id=self.cfg.client_id,
            clean_session=True,
        )
        client.on_connect = self._on_connect
        client.on_message = self._on_message
        client.on_disconnect = self._on_disconnect
        client.reconnect_delay_set(min_delay=1, max_delay=5)
        client.connect(broker.host, broker.port, keepalive=30)
        client.loop_start()
        with self._lock:
            self._client = client

    # --------------------------------------------------------------- callbacks
    def _on_connect(self, client: mqtt.Client, userdata: Any, flags: Any, reason_code: Any, properties: Any = None) -> None:
        rc = getattr(reason_code, "value", reason_code)
        if rc == 0:
            self.connected = True
            client.subscribe(self.cfg.telemetry_topic, qos=0)
            log.info("subscribed to %s", self.cfg.telemetry_topic)
        else:
            self.connected = False
            self.last_error = f"connect refused rc={rc}"
            log.warning("connect refused rc=%s", rc)

    def _on_disconnect(self, client: mqtt.Client, userdata: Any, *args: Any) -> None:
        self.connected = False
        log.warning("disconnected from broker")

    def _on_message(self, client: mqtt.Client, userdata: Any, msg: mqtt.MQTTMessage) -> None:
        if msg.topic != self.cfg.telemetry_topic:
            return
        self.messages_in += 1
        self.last_message_ts = int(time.time() * 1000)
        try:
            payload = json.loads(msg.payload.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            self.last_error = f"bad telemetry payload: {exc}"
            return
        if not isinstance(payload, dict):
            return
        try:
            self._on_telemetry(payload)
        except Exception:  # noqa: BLE001 - never kill the network thread
            log.exception("telemetry handler failed")


def _probe(host: str, port: int, timeout: float) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False
