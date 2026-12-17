"""Configuration loading for SolarSync.

Single source of truth is ``backend/config.json`` next to this package. Nothing
here is hard-coded except fallbacks that keep the service bootable if the file
is missing.
"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parent.parent
DEFAULT_CONFIG_PATH = BACKEND_DIR / "config.json"


@dataclass(frozen=True)
class Broker:
    name: str
    host: str
    port: int = 1883


@dataclass(frozen=True)
class MqttConfig:
    telemetry_topic: str = "solarsync/telemetry"
    command_topic: str = "solarsync/cmd"
    client_id: str = "solarsync-backend"
    brokers: tuple[Broker, ...] = (Broker("mosquitto-local", "127.0.0.1", 1883),)
    connect_timeout_s: float = 3.0
    retry_s: float = 10.0


@dataclass(frozen=True)
class RulesConfig:
    overload_w: float = 3500.0
    overload_hold_s: float = 3.0
    appliance_on_w: float = 1800.0
    appliance_on_hold_s: float = 600.0
    step_w: float = 900.0
    alert_cooldown_s: float = 120.0


@dataclass(frozen=True)
class AppConfig:
    raw: dict[str, Any] = field(default_factory=dict)
    mqtt: MqttConfig = field(default_factory=MqttConfig)
    rules: RulesConfig = field(default_factory=RulesConfig)
    db_path: Path = BACKEND_DIR / "solarsync.db"
    history_default_limit: int = 900
    history_max_limit: int = 5000
    cors_origins: tuple[str, ...] = ("http://localhost:5173", "http://127.0.0.1:5173")


def _brokers(raw: dict[str, Any]) -> tuple[Broker, ...]:
    out = []
    for b in raw.get("brokers", []):
        out.append(Broker(str(b["name"]), str(b["host"]), int(b.get("port", 1883))))
    return tuple(out) or MqttConfig.brokers


def load_config(path: str | os.PathLike[str] | None = None) -> AppConfig:
    cfg_path = Path(path) if path else Path(os.environ.get("SOLARSYNC_CONFIG", DEFAULT_CONFIG_PATH))
    raw: dict[str, Any] = {}
    if cfg_path.exists():
        raw = json.loads(cfg_path.read_text(encoding="utf-8"))

    mqtt_raw = raw.get("mqtt", {})
    rules_raw = raw.get("rules", {})
    storage_raw = raw.get("storage", {})
    server_raw = raw.get("server", {})

    db_name = storage_raw.get("db_path", "solarsync.db")
    db_path = Path(db_name)
    if not db_path.is_absolute():
        db_path = BACKEND_DIR / db_path

    return AppConfig(
        raw=raw,
        mqtt=MqttConfig(
            telemetry_topic=mqtt_raw.get("telemetry_topic", "solarsync/telemetry"),
            command_topic=mqtt_raw.get("command_topic", "solarsync/cmd"),
            client_id=mqtt_raw.get("client_id", "solarsync-backend"),
            brokers=_brokers(mqtt_raw),
            connect_timeout_s=float(mqtt_raw.get("connect_timeout_s", 3.0)),
            retry_s=float(mqtt_raw.get("retry_s", 10.0)),
        ),
        rules=RulesConfig(
            overload_w=float(rules_raw.get("overload_w", 3500.0)),
            overload_hold_s=float(rules_raw.get("overload_hold_s", 3.0)),
            appliance_on_w=float(rules_raw.get("appliance_on_w", 1800.0)),
            appliance_on_hold_s=float(rules_raw.get("appliance_on_hold_s", 600.0)),
            step_w=float(rules_raw.get("step_w", 900.0)),
            alert_cooldown_s=float(rules_raw.get("alert_cooldown_s", 120.0)),
        ),
        db_path=db_path,
        history_default_limit=int(storage_raw.get("history_default_limit", 900)),
        history_max_limit=int(storage_raw.get("history_max_limit", 5000)),
        cors_origins=tuple(server_raw.get("cors_origins", ["http://localhost:5173"])),
    )


def tariff_block(cfg: AppConfig) -> dict[str, Any]:
    return dict(cfg.raw.get("tariff", {}))
