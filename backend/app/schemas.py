"""Shared value objects: telemetry packet, alerts, API payloads.

``Telemetry`` is a plain dataclass on purpose -- the rules engine and its tests
must not depend on pydantic, so the engines stay importable in a bare venv.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Any


def now_ms() -> int:
    return int(time.time() * 1000)


@dataclass
class Telemetry:
    """One packet from the node. 1 Hz per the proposal."""

    solar_w: float = 0.0
    load_w: float = 0.0
    grid_w: float = 0.0
    v_rms: float = 0.0
    relay_1: bool = False
    relay_2: bool = False
    ts: int = 0

    @property
    def ts_ms(self) -> int:
        return self.ts or now_ms()

    @classmethod
    def from_payload(cls, data: dict[str, Any]) -> "Telemetry":
        """Tolerant parse: the node may omit ``grid_w``, which we then derive.

        Grid draw is defined by the proposal as ``max(0, load - solar)``: solar
        serves the load first and only the shortfall is imported.
        """
        solar = _f(data.get("solar_w"))
        load = _f(data.get("load_w"))
        raw_grid = data.get("grid_w")
        grid = _f(raw_grid) if raw_grid is not None else max(0.0, load - solar)
        return cls(
            solar_w=solar,
            load_w=load,
            grid_w=max(0.0, grid),
            v_rms=_f(data.get("v_rms")),
            relay_1=bool(data.get("relay_1", False)),
            relay_2=bool(data.get("relay_2", False)),
            ts=int(_f(data.get("ts")) or now_ms()),
        )

    def as_dict(self) -> dict[str, Any]:
        return {
            "solar_w": round(self.solar_w, 2),
            "load_w": round(self.load_w, 2),
            "grid_w": round(self.grid_w, 2),
            "v_rms": round(self.v_rms, 2),
            "relay_1": self.relay_1,
            "relay_2": self.relay_2,
            "ts": self.ts,
        }


def _f(value: Any) -> float:
    try:
        if value is None:
            return 0.0
        return float(value)
    except (TypeError, ValueError):
        return 0.0


@dataclass
class Alert:
    ts: int
    severity: str  # "warning" | "alert"
    code: str
    message: str
    source: str = "rules"

    def as_dict(self) -> dict[str, Any]:
        return {
            "ts": self.ts,
            "severity": self.severity,
            "code": self.code,
            "message": self.message,
            "source": self.source,
        }


@dataclass
class RuleDecision:
    """What the rules engine wants the caller to do after one sample."""

    relay_cutoff: bool = False
    alerts: list[Alert] = field(default_factory=list)

    @property
    def empty(self) -> bool:
        return not self.relay_cutoff and not self.alerts
