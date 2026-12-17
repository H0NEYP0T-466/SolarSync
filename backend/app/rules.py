"""Rules engine: safety cutoff and anomaly detection.

Three rules, all fed one telemetry sample at a time and all driven by an
explicit ``now`` argument so the tests never sleep:

1. ``OVERLOAD_TRIP``     -- load above the configured watt threshold for
                            ``overload_hold_s`` seconds -> both relays off,
                            latched until a human resets it. A brief spike
                            (motor inrush) must not trip the house, hence the
                            hold window.
2. ``APPLIANCE_LEFT_ON`` -- load above ``appliance_on_w`` continuously for
                            ``appliance_on_hold_s`` seconds -> warning.
3. ``CONSUMPTION_STEP``  -- load jumps by more than ``step_w`` between two
                            consecutive samples -> warning.

Alerts are de-duplicated by code with a cooldown, so a sustained condition
produces one alert, not one per second.

The engine holds state but performs no I/O. It returns a ``RuleDecision`` and
the caller decides what to publish or persist.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from .config import RulesConfig
from .schemas import Alert, RuleDecision, Telemetry, now_ms

# Alert codes, exported so the API and the UI can refer to them by name.
OVERLOAD_TRIP = "OVERLOAD_TRIP"
APPLIANCE_LEFT_ON = "APPLIANCE_LEFT_ON"
CONSUMPTION_STEP = "CONSUMPTION_STEP"


@dataclass
class RulesSnapshot:
    tripped: bool
    overload_w: float
    load_w: float
    overload_elapsed_s: float
    appliance_elapsed_s: float
    last_load_w: float

    def as_dict(self) -> dict[str, Any]:
        return {
            "tripped": self.tripped,
            "overload_w": self.overload_w,
            "load_w": self.load_w,
            "overload_elapsed_s": round(self.overload_elapsed_s, 2),
            "appliance_elapsed_s": round(self.appliance_elapsed_s, 2),
            "last_load_w": round(self.last_load_w, 2),
        }


class RulesEngine:
    def __init__(self, config: RulesConfig) -> None:
        self.config = config
        self.tripped = False
        self._over_since: float | None = None
        self._appliance_since: float | None = None
        self._last_load: float | None = None
        self._last_alert_at: dict[str, float] = {}
        self._last_load_w = 0.0
        self._now = 0.0
        self._step_mute_samples = 0

    # --------------------------------------------------------------- settings
    def update(self, **kwargs: Any) -> RulesConfig:
        """Live-update thresholds. Only known fields are accepted."""
        allowed = {
            "overload_w",
            "overload_hold_s",
            "appliance_on_w",
            "appliance_on_hold_s",
            "step_w",
            "alert_cooldown_s",
        }
        unknown = set(kwargs) - allowed
        if unknown:
            raise ValueError(f"unknown rule fields: {sorted(unknown)}")
        merged = {**self.config.__dict__, **{k: float(v) for k, v in kwargs.items() if v is not None}}
        self.config = RulesConfig(**merged)
        return self.config

    def reset(self) -> None:
        """Clear a latched overload trip. Called from the dashboard."""
        self.tripped = False
        self._over_since = None
        self._step_mute_samples = 0
        self._last_alert_at.pop(OVERLOAD_TRIP, None)

    # -------------------------------------------------------------- evaluation
    def evaluate(self, t: Telemetry, now: float | None = None) -> RuleDecision:
        # ``now`` is seconds. Only the fallback needs the ms -> s conversion.
        now = now if now is not None else now_ms() / 1000.0
        self._now = now
        self._last_load_w = t.load_w
        decision = RuleDecision()

        self._check_overload(t, now, decision)
        self._check_appliance_left_on(t, now, decision)
        self._check_step(t, now, decision)

        self._last_load = t.load_w
        return decision

    # ------------------------------------------------------------------- rules
    def _check_overload(self, t: Telemetry, now: float, decision: RuleDecision) -> None:
        cfg = self.config
        if self.tripped:
            # Already latched; the caller is expected to have cut the relays.
            return

        if t.load_w <= cfg.overload_w:
            self._over_since = None
            return

        if self._over_since is None:
            self._over_since = now
            return

        elapsed = now - self._over_since
        if elapsed < cfg.overload_hold_s:
            return

        self.tripped = True
        self._over_since = None
        # The cut itself drops the load by kilowatts. Without this the next
        # samples would report a CONSUMPTION_STEP caused by our own action and
        # bury the overload alert under a second, meaningless one. Two samples:
        # the one the trip lands on, plus the one where the relays actually open.
        self._step_mute_samples = 2
        decision.relay_cutoff = True
        decision.alerts.append(
            self._alert(
                now,
                OVERLOAD_TRIP,
                "alert",
                f"Overload {t.load_w:.0f} W above the {cfg.overload_w:.0f} W limit for {elapsed:.1f} s — relays cut",
            )
        )
        self._last_alert_at[OVERLOAD_TRIP] = now

    def _check_appliance_left_on(self, t: Telemetry, now: float, decision: RuleDecision) -> None:
        cfg = self.config
        if t.load_w < cfg.appliance_on_w:
            self._appliance_since = None
            return

        if self._appliance_since is None:
            self._appliance_since = now
            return

        elapsed = now - self._appliance_since
        if elapsed < cfg.appliance_on_hold_s:
            return
        if not self._cooldown_ok(APPLIANCE_LEFT_ON, now):
            return

        minutes = elapsed / 60.0
        decision.alerts.append(
            self._alert(
                now,
                APPLIANCE_LEFT_ON,
                "warning",
                f"Load held above {cfg.appliance_on_w:.0f} W for {minutes:.1f} min — appliance left on",
            )
        )
        self._last_alert_at[APPLIANCE_LEFT_ON] = now

    def _check_step(self, t: Telemetry, now: float, decision: RuleDecision) -> None:
        cfg = self.config
        if self._last_load is None:
            return
        if self._step_mute_samples > 0:
            self._step_mute_samples -= 1
            return
        delta = t.load_w - self._last_load
        if abs(delta) < cfg.step_w:
            return
        if not self._cooldown_ok(CONSUMPTION_STEP, now):
            return

        sign = "+" if delta > 0 else "-"
        decision.alerts.append(
            self._alert(
                now,
                CONSUMPTION_STEP,
                "warning",
                f"Consumption step {sign}{abs(delta):.0f} W in 1 s ({self._last_load:.0f} W → {t.load_w:.0f} W)",
            )
        )
        self._last_alert_at[CONSUMPTION_STEP] = now

    # ----------------------------------------------------------------- helpers
    def _cooldown_ok(self, code: str, now: float) -> bool:
        last = self._last_alert_at.get(code)
        if last is None:
            return True
        return (now - last) >= self.config.alert_cooldown_s

    def _alert(self, now: float, code: str, severity: str, message: str) -> Alert:
        return Alert(ts=int(now * 1000), severity=severity, code=code, message=message)

    # ---------------------------------------------------------------- readback
    def snapshot(self) -> RulesSnapshot:
        now = self._now
        return RulesSnapshot(
            tripped=self.tripped,
            overload_w=self.config.overload_w,
            load_w=self._last_load_w,
            overload_elapsed_s=(now - self._over_since) if self._over_since is not None else 0.0,
            appliance_elapsed_s=(now - self._appliance_since) if self._appliance_since is not None else 0.0,
            last_load_w=self._last_load or 0.0,
        )
