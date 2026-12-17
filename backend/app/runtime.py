"""Runtime: the ingest pipeline, live state, and WebSocket fan-out.

Flow per telemetry packet (called on the MQTT network thread):

    payload -> Telemetry -> derive grid_w -> integrate energy -> price it
            -> INSERT into SQLite -> run rules -> broadcast over WebSocket

The cost model only charges **grid import**, because that is what WAPDA bills.
Solar is free at the point of use, so the same tariff engine is also used to
price the solar offset -- the rupees that were not spent -- which is the number
that answers the proposal's "no way to see when solar generation is being
wasted".
"""

from __future__ import annotations

import asyncio
import datetime as dt
import logging
import time
from typing import Any

from .bus import Bus
from .config import AppConfig
from .db import Store
from .rules import RulesEngine
from .schemas import Telemetry
from .tariff import Tariff

log = logging.getLogger("solarsync.runtime")

MAX_GAP_S = 10.0  # ignore integration gaps longer than this (backend was down)
DEFAULT_DT_S = 1.0


class Hub:
    """Minimal WebSocket fan-out. No rooms, no auth -- one dashboard per lab."""

    def __init__(self) -> None:
        self._clients: set[Any] = set()
        self._lock = asyncio.Lock()

    async def connect(self, ws: Any) -> None:
        await ws.accept()
        async with self._lock:
            self._clients.add(ws)

    async def disconnect(self, ws: Any) -> None:
        async with self._lock:
            self._clients.discard(ws)

    @property
    def count(self) -> int:
        return len(self._clients)

    async def broadcast(self, message: dict[str, Any]) -> None:
        async with self._lock:
            targets = list(self._clients)
        for ws in targets:
            try:
                await ws.send_json(message)
            except Exception:  # noqa: BLE001 - client vanished mid-send
                async with self._lock:
                    self._clients.discard(ws)


class Runtime:
    def __init__(self, cfg: AppConfig, store: Store, tariff: Tariff) -> None:
        self.cfg = cfg
        self.store = store
        self.tariff = tariff
        self.rules = RulesEngine(cfg.rules)
        self.hub = Hub()
        self.bus = Bus(cfg.mqtt, self.ingest)
        self.loop: asyncio.AbstractEventLoop | None = None

        self.started_at = int(time.time() * 1000)
        self.last_sample: Telemetry | None = None
        self.last_sample_at: int | None = None
        self._last_ts_ms: int | None = None

        self.relays = {1: False, 2: False}
        self.session_cost_pkr = 0.0
        self.session_grid_kwh = 0.0
        self.session_solar_kwh = 0.0
        self.solar_offset_pkr = 0.0
        self.sample_count = 0
        self.trip_load_w: float | None = None
        self._last_cutoff_assert = 0.0

        month_start = _month_start_ms()
        self.month_units_kwh = store.grid_energy_kwh(month_start)

        self._last_schedule_state: dict[int, bool] = {}

    # ---------------------------------------------------------------- lifecycle
    def start(self, loop: asyncio.AbstractEventLoop) -> None:
        self.loop = loop
        self.bus.start()

    def stop(self) -> None:
        self.bus.stop()

    # ------------------------------------------------------------------ ingest
    def ingest(self, payload: dict[str, Any]) -> None:
        """Handle one telemetry packet. Thread-safe; called from the MQTT thread."""
        t = Telemetry.from_payload(payload)
        if t.ts <= 0:
            t.ts = int(time.time() * 1000)

        gap_s = DEFAULT_DT_S
        if self._last_ts_ms is not None:
            gap_s = (t.ts - self._last_ts_ms) / 1000.0
            if gap_s <= 0 or gap_s > MAX_GAP_S:
                gap_s = DEFAULT_DT_S
        self._last_ts_ms = t.ts

        # --- energy integration -------------------------------------------------
        grid_kwh = t.grid_w * gap_s / 3600.0 / 1000.0
        solar_kwh = t.solar_w * gap_s / 3600.0 / 1000.0
        prior_units = self.month_units_kwh
        self.month_units_kwh += grid_kwh
        self.session_grid_kwh += grid_kwh
        self.session_solar_kwh += solar_kwh

        # --- pricing ------------------------------------------------------------
        step_cost = self.tariff.incremental_cost(grid_kwh, prior_units)
        self.session_cost_pkr += step_cost
        # What the same energy would have cost had solar not covered it.
        self.solar_offset_pkr += self.tariff.incremental_cost(solar_kwh, prior_units + grid_kwh)

        # --- persist ------------------------------------------------------------
        self.store.insert_reading(t)

        # --- rules --------------------------------------------------------------
        decision = self.rules.evaluate(t)
        for alert in decision.alerts:
            self.store.insert_alert(alert)
            log.info("alert %s: %s", alert.code, alert.message)

        if decision.relay_cutoff:
            self.trip_load_w = t.load_w
            self._last_cutoff_assert = time.monotonic()
            for relay in (1, 2):
                self.set_relay(relay, False, reason="overload-cutoff")

        # --- state --------------------------------------------------------------
        self.last_sample = t
        self.last_sample_at = int(time.time() * 1000)
        self.relays[1] = t.relay_1
        self.relays[2] = t.relay_2
        self.sample_count += 1

        # A latched trip is a safety state, not a suggestion: if the node
        # reboots or reconnects reporting its relays closed, drive them open
        # again. Throttled so a stubborn node cannot turn this into a command
        # flood.
        if self.rules.tripped and (t.relay_1 or t.relay_2):
            now_mono = time.monotonic()
            if now_mono - self._last_cutoff_assert >= 2.0:
                self._last_cutoff_assert = now_mono
                log.warning("trip latched but node reports relays closed -- re-asserting cutoff")
                for relay in (1, 2):
                    self.set_relay(relay, False, reason="overload-latched")

        self._broadcast(
            {
                "type": "tick",
                "sample": t.as_dict(),
                "state": self.snapshot(),
                "alerts": [a.as_dict() for a in decision.alerts],
            }
        )

    # ------------------------------------------------------------------ relays
    def set_relay(self, relay: int, state: bool, reason: str = "manual") -> bool:
        if relay not in (1, 2):
            raise ValueError("relay must be 1 or 2")
        if self.rules.tripped and state:
            # A latched overload trip must be cleared before relays come back.
            log.warning("relay %s ON refused: overload trip latched", relay)
            return False
        sent = self.bus.publish_command(relay, state)
        self.relays[relay] = state
        self._broadcast(
            {
                "type": "relay",
                "relays": {"1": self.relays[1], "2": self.relays[2]},
                "relay": relay,
                "state": state,
                "delivered": sent,
                "reason": reason,
            }
        )
        return sent

    # --------------------------------------------------------------- schedules
    def schedule_tick(self, now: dt.datetime | None = None) -> None:
        """Edge-triggered schedule actuation, called once per second.

        Only publishes when the *desired* state changes, so a manual override
        survives until the next schedule boundary instead of being stomped
        every second.
        """
        if self.rules.tripped:
            return
        now = now or dt.datetime.now()
        minute = now.hour * 60 + now.minute
        weekday = now.weekday()  # 0 = Monday

        desired = {1: False, 2: False}
        for s in self.store.list_schedules():
            if not s["enabled"] or weekday not in s["days"]:
                continue
            if _in_window(minute, s["start_min"], s["end_min"]):
                desired[s["relay"]] = True

        for relay, want in desired.items():
            if self._last_schedule_state.get(relay) == want:
                continue
            self._last_schedule_state[relay] = want
            if self.relays.get(relay) != want:
                self.set_relay(relay, want, reason="schedule")

    # ------------------------------------------------------------------- state
    def source(self) -> str:
        t = self.last_sample
        if t is None:
            return "idle"
        if t.solar_w <= 1.0 and t.grid_w <= 1.0:
            return "idle"
        if t.solar_w > 1.0 and t.grid_w <= 1.0:
            return "solar"
        if t.solar_w > 1.0 and t.grid_w > 1.0:
            return "mixed"
        return "grid"

    def snapshot(self) -> dict[str, Any]:
        t = self.last_sample
        slab = self.tariff.slab_for(self.month_units_kwh)
        return {
            "online": self.online,
            "source": self.source(),
            "last_sample_ts": self.last_sample.ts if t else None,
            "last_sample_at": self.last_sample_at,
            "sample": t.as_dict() if t else None,
            "relays": {"1": self.relays[1], "2": self.relays[2]},
            "cost": {
                "session_pkr": round(self.session_cost_pkr, 4),
                "month_pkr": round(self.tariff.total_bill(self.month_units_kwh), 2),
                "month_units_kwh": round(self.month_units_kwh, 3),
                "session_grid_kwh": round(self.session_grid_kwh, 4),
                "session_solar_kwh": round(self.session_solar_kwh, 4),
                "solar_offset_pkr": round(self.solar_offset_pkr, 4),
                "marginal_rate": round(self.tariff.marginal_rate(self.month_units_kwh), 4),
                "slab": slab.label or "",
                "currency": self.tariff.currency,
                "verified": self.tariff.verified,
            },
            "rules": {**self.rules.snapshot().as_dict(), "trip_load_w": self.trip_load_w},
            "mqtt": self.bus.status(),
            "counters": {
                "samples": self.sample_count,
                "readings": self.store.reading_count(),
                "ws_clients": self.hub.count,
                "uptime_s": round((int(time.time() * 1000) - self.started_at) / 1000.0, 1),
            },
        }

    @property
    def online(self) -> bool:
        if self.last_sample_at is None:
            return False
        return (int(time.time() * 1000) - self.last_sample_at) < 5000

    # -------------------------------------------------------------- broadcast
    def _broadcast(self, message: dict[str, Any]) -> None:
        if self.loop is None or self.loop.is_closed():
            return
        try:
            asyncio.run_coroutine_threadsafe(self.hub.broadcast(message), self.loop)
        except RuntimeError:
            pass


def _month_start_ms() -> int:
    now = dt.datetime.now()
    first = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    return int(first.timestamp() * 1000)


def _in_window(minute: int, start: int, end: int) -> bool:
    """Inclusive start, exclusive end. Handles windows that cross midnight."""
    if start == end:
        return False
    if start < end:
        return start <= minute < end
    return minute >= start or minute < end
