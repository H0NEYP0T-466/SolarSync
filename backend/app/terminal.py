"""Console view of verified UART replies. No control decisions happen here."""
import os
import sys
import time
from typing import TYPE_CHECKING, NamedTuple

if TYPE_CHECKING:
    from .controller import Sensors

CHANNELS = ("Fridge", "Fans", "Lights", "TV", "Iron", "AC", "Custom load")
COLORS = {"Solar": 33, "Hybrid": 36, "Battery": 32, "WAPDA": 35,
          "Blackout": 31, "Idle": 37}
HEADER = (f" TIME   {'SOURCE':8} {'PV':>7} {'HOME':>8} {'GRID':>7}"
          f"   {'BATTERY FLOW':<14} {'SOC':>6}  {'UART':>8}")


class Decision(NamedTuple):
    source: str
    mask: int
    loads: tuple[int, ...]
    grid: bool
    sensor: bool
    flow: str
    reserve: int
    limit: int


def color(text: str, code: int) -> str:
    if not sys.stdout.isatty() or "NO_COLOR" in os.environ or os.getenv("TERM") == "dumb":
        return text
    return f"\033[1;{code}m{text}\033[0m"


def event(message: str, code: int = 36):
    print(color(f"  > {message}", code), flush=True)


class DecisionFeed:
    def __init__(self):
        self.last: Decision | None = None
        self.last_minute = -1
        self.last_solar = -1
        self.last_print = 0.0
        self.rows = 0

    def show(self, s: "Sensors", source: str, mask: int, load: int, grid: int,
             discharge: int, charge: int, ms: float):
        now = time.monotonic()
        flow = "Charge" if charge else "Supply" if discharge else "Standby"
        if not s.battery:
            flow = "Off"
        elif not s.sensor:
            flow = "Isolated"

        # Coalesce paused heartbeats and accelerated ticks, never relay or source changes.
        key = Decision(source, mask, tuple(s.loads), s.grid, s.sensor, flow, s.reserve, s.limit)
        if key == self.last:
            if s.minute == self.last_minute and s.solar == self.last_solar:
                return
            if now - self.last_print < 0.75 and s.minute // 60 == self.last_minute // 60:
                return
        if self.rows % 16 == 0:
            print("\n" + color(HEADER, 37))
        if self.last is not None and self.last.source != source:
            event(f"Switched from {self.last.source} to {source}", COLORS[source])
        if key != self.last:
            if not s.grid and (not self.last or self.last.grid):
                event("WAPDA outage", 31)
            elif s.grid and self.last and not self.last.grid:
                event("WAPDA restored", 32)
            if not s.sensor and (not self.last or self.last.sensor):
                event("Solar sensor fault. Solar and battery isolated.", 31)
            elif s.sensor and self.last and not self.last.sensor:
                event("Solar sensor restored", 32)
            shed, restored = [], []
            for i, name in enumerate(CHANNELS):
                bit = 1 << i
                was_shed = self.last and self.last.loads[i] and not self.last.mask & bit
                if s.loads[i] and not mask & bit and not was_shed:
                    shed.append(name)
                if was_shed and mask & bit:
                    restored.append(name)
            if shed:
                event(f"Suspended {', '.join(shed)} | Requested {sum(s.loads)} W, delivered {load} W", 33)
            if restored:
                event(f"Reconnected {', '.join(restored)}", 32)
            if source == "WAPDA":
                event("WAPDA supplies the entire home. Local power cannot cover demand.", 35)
            elif source == "Hybrid":
                event(f"Solar supplies {load - discharge} W and battery supplies {discharge} W.", 36)

        clock = f"{s.minute // 60:02}:{s.minute % 60:02}"
        pv = f"{s.solar} W" if s.sensor else "FAULT"
        battery = f"{flow} {charge or discharge} W" if charge or discharge else flow
        print(f" {clock}  {color(source.ljust(8), COLORS[source])} {pv:>7} {load:>6} W {grid:>5} W"
              f"   {battery:<14} {s.energy / 40000:5.1f}%  {ms:5.2f} ms", flush=True)
        self.last = key
        self.last_minute = s.minute
        self.last_solar = s.solar
        self.last_print = now
        self.rows += 1
