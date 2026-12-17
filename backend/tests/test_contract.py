"""Contract tests: the exact bytes the ESP32 sketch emits must parse here.

The sketch cannot be compiled in this repo (no ESP32 toolchain), so the next
best guarantee is that its published payload shape is pinned. These strings are
copied from what `publishTelemetry()` in firmware/sketch.ino produces:

    doc["solar_w"] = serialized(String(solarW, 1));   -> one decimal place
    ...
    doc["ts"] = epochMs();                            -> 64-bit ms, or 0 pre-NTP

If someone changes a field name or type on either side, this fails loudly
instead of the dashboard silently showing zeros.
"""

from __future__ import annotations

import json

import pytest

from app.schemas import Telemetry

# Literal output of the sketch at a moment when solar is covering part of the load.
NODE_PAYLOAD = (
    '{"solar_w":2410.0,"load_w":1830.0,"grid_w":0.0,'
    '"v_rms":219.4,"relay_1":true,"relay_2":false,"ts":1796651061537}'
)

# Pre-NTP boot: the sketch sends ts=0 and expects the backend to stamp it.
NODE_PAYLOAD_NO_CLOCK = (
    '{"solar_w":1200.0,"load_w":1800.0,"grid_w":600.0,'
    '"v_rms":220.0,"relay_1":false,"relay_2":false,"ts":0}'
)


def test_sketch_payload_parses() -> None:
    t = Telemetry.from_payload(json.loads(NODE_PAYLOAD))
    assert t.solar_w == pytest.approx(2410.0)
    assert t.load_w == pytest.approx(1830.0)
    assert t.grid_w == pytest.approx(0.0)
    assert t.v_rms == pytest.approx(219.4)
    assert t.relay_1 is True
    assert t.relay_2 is False
    assert t.ts == 1796651061537


def test_sketch_payload_round_trips_to_wire_shape() -> None:
    """The backend's own serialisation must stay consumable by the dashboard."""
    d = Telemetry.from_payload(json.loads(NODE_PAYLOAD)).as_dict()
    assert set(d) == {"solar_w", "load_w", "grid_w", "v_rms", "relay_1", "relay_2", "ts"}
    assert isinstance(d["relay_1"], bool)
    assert isinstance(d["ts"], int)


def test_missing_clock_is_stamped_by_backend() -> None:
    """A node that has not reached NTP sends ts=0; that must not become epoch 0."""
    t = Telemetry.from_payload(json.loads(NODE_PAYLOAD_NO_CLOCK))
    assert t.ts > 1_700_000_000_000


def test_grid_agrees_with_sketch_arithmetic() -> None:
    """Sketch: grid = max(0, load - solar). Backend derives the same when absent."""
    for solar, load in ((2410.0, 1830.0), (1200.0, 1800.0), (0.0, 900.0), (3000.0, 3000.0)):
        wire = {"solar_w": solar, "load_w": load, "v_rms": 220.0}
        assert Telemetry.from_payload(wire).grid_w == pytest.approx(max(0.0, load - solar))


def test_relay_command_shape_matches_what_the_sketch_parses() -> None:
    """bus.publish_command emits this; sketch's onCommand reads relay/state."""
    from app.bus import Bus
    from app.config import MqttConfig

    sent: list[tuple[str, str]] = []

    class FakeClient:
        def publish(self, topic: str, payload: str, qos: int = 0, retain: bool = False):
            sent.append((topic, payload))

            class Info:
                rc = 0

            return Info()

    bus = Bus(MqttConfig(), lambda _: None)
    bus._client = FakeClient()  # type: ignore[assignment]
    bus.connected = True

    assert bus.publish_command(1, True) is True
    topic, payload = sent[0]
    assert topic == "solarsync/cmd"
    body = json.loads(payload)
    assert body == {"relay": 1, "state": True}
    assert isinstance(body["relay"], int)
    assert isinstance(body["state"], bool)
