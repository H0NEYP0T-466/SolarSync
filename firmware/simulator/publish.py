#!/usr/bin/env python3
"""SolarSync node simulator.

Fakes the ESP32 so the whole loop can be demonstrated without Wokwi: it
publishes the same JSON on the same topic at the same rate, and it honours the
same relay commands, so the backend cannot tell it apart from the real node.

The three demo scenarios come straight from the proposal (Phase 4):
    surplus   solar well above load, grid pinned at zero
    cloud     generation collapses and recovers, grid takes the shortfall
    overload  load climbs past the threshold and the rules engine cuts the relays
    cycle     rotates through all three, ~45 s each, for an unattended demo

Usage:
    python publish.py --scenario surplus
    python publish.py --scenario overload --broker broker.hivemq.com:1883
    python publish.py --scenario cycle --duration 300
"""

from __future__ import annotations

import argparse
import json
import math
import random
import signal
import socket
import sys
import time
from dataclasses import dataclass, field

try:
    import paho.mqtt.client as mqtt
except ImportError:  # pragma: no cover
    sys.exit("paho-mqtt is missing. Run: pip install -r ../requirements.txt")

TOPIC_TELEMETRY = "solarsync/telemetry"
TOPIC_COMMAND = "solarsync/cmd"

BROKER_CANDIDATES = [
    ("mosquitto-local", "127.0.0.1", 1883),
    ("hivemq-public", "broker.hivemq.com", 1883),
]

V_NOMINAL = 220.0
V_SAG_PER_KW = 1.8

# Appliance draws, in watts. Relay 1 is the heavy one (water motor / heater),
# relay 2 the secondary (AC / iron). Cutting a relay removes its draw, which is
# what makes the dashboard's relay toggle visible on the chart.
BASE_W = 260.0
APPLIANCE_1_W = 1850.0
APPLIANCE_2_W = 780.0

SUN_CYCLE_S = 180.0


@dataclass
class NodeState:
    relay_1: bool = True
    relay_2: bool = True
    scenario: str = "surplus"
    started: float = field(default_factory=time.monotonic)
    published: int = 0
    commands: int = 0


def solar_watts(t: float, scenario: str, rng: random.Random) -> float:
    """Synthetic daylight curve. Independent of wall clock so a 6 pm demo still
    shows a sun; the cycle is compressed to 180 s."""
    phase = (t % SUN_CYCLE_S) / SUN_CYCLE_S
    elevation = max(0.0, math.sin(math.pi * phase))

    if scenario == "surplus":
        peak, cloud = 3400.0, 1.0
    elif scenario == "cloud":
        peak = 3000.0
        # Two cloud banks pass over: a slow dip plus a fast flicker.
        cloud = 0.35 + 0.65 * (0.5 + 0.5 * math.sin(t * 0.18))
        cloud *= 0.85 + 0.15 * math.sin(t * 1.9)
    elif scenario == "overload":
        peak, cloud = 700.0, 1.0
    else:  # cycle
        peak, cloud = 3200.0, 1.0

    jitter = 1.0 + rng.uniform(-0.02, 0.02)
    return max(0.0, peak * elevation * cloud * jitter)


def load_watts(t: float, st: NodeState, rng: random.Random) -> float:
    load = BASE_W + rng.uniform(-25.0, 25.0)
    if st.relay_1:
        load += APPLIANCE_1_W * (1.0 + rng.uniform(-0.01, 0.01))
    if st.relay_2:
        load += APPLIANCE_2_W * (1.0 + rng.uniform(-0.01, 0.01))

    if st.scenario == "overload":
        # An unattributed load ramps in over 12 s and stays: this is the
        # condition the overload rule is supposed to catch.
        ramp = min(1.0, max(0.0, (t - 8.0) / 12.0))
        load += 1250.0 * ramp
    elif st.scenario == "cycle":
        ramp = min(1.0, max(0.0, (t - 8.0) / 12.0))
        load += 1250.0 * ramp if (t % 135.0) > 90.0 else 0.0

    return max(0.0, load)


def scenario_for(t: float, base: str) -> str:
    if base != "cycle":
        return base
    # 45 s per act: surplus -> cloud -> overload -> surplus ...
    return ("surplus", "cloud", "overload")[int(t // 45.0) % 3]


def build_payload(t: float, st: NodeState, rng: random.Random) -> dict:
    scenario = scenario_for(t, st.scenario)
    solar = solar_watts(t, scenario, rng)
    load = load_watts(t, st, rng)
    grid = max(0.0, load - solar)
    v_rms = V_NOMINAL - (load / 1000.0) * V_SAG_PER_KW + rng.uniform(-0.8, 0.8)

    return {
        "solar_w": round(solar, 1),
        "load_w": round(load, 1),
        "grid_w": round(grid, 1),
        "v_rms": round(v_rms, 1),
        "relay_1": st.relay_1,
        "relay_2": st.relay_2,
        "ts": int(time.time() * 1000),
    }


def pick_broker(explicit: str | None, timeout: float = 3.0) -> tuple[str, str, int]:
    if explicit:
        host, _, port = explicit.partition(":")
        return ("explicit", host, int(port or 1883))
    for name, host, port in BROKER_CANDIDATES:
        try:
            with socket.create_connection((host, port), timeout=timeout):
                return (name, host, port)
        except OSError:
            continue
    sys.exit("no broker reachable (tried localhost:1883 and broker.hivemq.com:1883)")


def main() -> int:
    ap = argparse.ArgumentParser(description="SolarSync node simulator")
    ap.add_argument(
        "--scenario",
        default="cycle",
        choices=["surplus", "cloud", "overload", "cycle"],
        help="demo scenario from the proposal (default: cycle)",
    )
    ap.add_argument("--broker", default=None, help="host[:port]; default probes local then HiveMQ")
    ap.add_argument("--rate", type=float, default=1.0, help="seconds between packets (default 1.0)")
    ap.add_argument("--duration", type=float, default=0.0, help="stop after N seconds (0 = run forever)")
    ap.add_argument("--seed", type=int, default=None, help="RNG seed for reproducible runs")
    ap.add_argument("--quiet", action="store_true", help="only print scenario changes and commands")
    args = ap.parse_args()

    rng = random.Random(args.seed)
    st = NodeState(scenario=args.scenario, started=time.monotonic())
    name, host, port = pick_broker(args.broker)
    print(f"[sim] broker   {name} @ {host}:{port}")
    print(f"[sim] scenario {args.scenario} | rate {args.rate}s | topic {TOPIC_TELEMETRY}")

    client = mqtt.Client(
        callback_api_version=mqtt.CallbackAPIVersion.VERSION2,
        client_id=f"solarsync-sim-{random.randint(1000, 9999)}",
        clean_session=True,
    )

    def on_connect(c, userdata, flags, rc, properties=None):
        if getattr(rc, "value", rc) == 0:
            c.subscribe(TOPIC_COMMAND)
            print(f"[sim] connected, subscribed {TOPIC_COMMAND}")

    def on_message(c, userdata, msg):
        try:
            cmd = json.loads(msg.payload.decode())
            relay = int(cmd["relay"])
            state = bool(cmd["state"])
        except (ValueError, KeyError, TypeError, UnicodeDecodeError) as exc:
            print(f"[sim] bad command: {exc}")
            return
        if relay == 1:
            st.relay_1 = state
        elif relay == 2:
            st.relay_2 = state
        else:
            print(f"[sim] unknown relay {relay}")
            return
        st.commands += 1
        print(f"[sim] CMD relay {relay} -> {'ON' if state else 'OFF'}  (r1={st.relay_1} r2={st.relay_2})")

    client.on_connect = on_connect
    client.on_message = on_message
    client.connect(host, port, keepalive=30)
    client.loop_start()

    stop = False

    def handle_signal(signum, frame):
        nonlocal stop
        stop = True

    signal.signal(signal.SIGINT, handle_signal)
    signal.signal(signal.SIGTERM, handle_signal)

    t0 = time.monotonic()
    next_tick = t0
    last_scenario = None

    try:
        while not stop:
            t = time.monotonic() - t0
            if args.duration and t >= args.duration:
                break

            payload = build_payload(t, st, rng)
            client.publish(TOPIC_TELEMETRY, json.dumps(payload), qos=0)
            st.published += 1

            current = scenario_for(t, st.scenario)
            if current != last_scenario:
                last_scenario = current
                print(f"[sim] --- scenario: {current.upper()} ---")

            if not args.quiet:
                print(
                    f"[sim] solar={payload['solar_w']:7.0f}W load={payload['load_w']:7.0f}W "
                    f"grid={payload['grid_w']:7.0f}W v={payload['v_rms']:5.1f} "
                    f"r1={'ON ' if st.relay_1 else 'OFF'} r2={'ON ' if st.relay_2 else 'OFF'}"
                )

            next_tick += args.rate
            time.sleep(max(0.0, next_tick - time.monotonic()))
    finally:
        client.loop_stop()
        client.disconnect()
        print(f"[sim] published {st.published} packets, received {st.commands} commands")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
