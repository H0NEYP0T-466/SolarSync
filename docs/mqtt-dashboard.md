# MQTT dashboard and Wokwi guide

[Back to SolarSync](../README.md) · [ESP32-S3 lab guide](esp32-lab.md)

![MQTT dashboard](dashboard.png)

Open <http://127.0.0.1:5173/?live> for the original dashboard. This separate mode communicates with the backend and controls two appliance relays. The classroom simulator never sends commands to the board. The rest of this guide covers live mode.

Source-aware smart energy management for hybrid solar/grid homes.

Measures solar generation and household load on separate channels, shows both live
against the grid draw, prices consumption in PKR through WAPDA slab tariffs,
switches two loads, schedules them into the solar-surplus window, cuts the load on
overload, and raises alerts on anomalous consumption.

**LGU IoT Lab** — M. Fezan (FALL-23BSCS-466, backend/control/integration),
Shoaib Rafiq (FALL-23BSCS-479, firmware/Wokwi), Umer Malik (FALL-23BSCS-628,
dashboard/visualization/alerts), Muhammad Zain (FALL-23BSCS-530) and Hammad Hanif (FALL-23BSCS-469).

---

## What is in the box

```
SolarSync/
├── backend/                  FastAPI service (Python 3)
│   ├── app/
│   │   ├── main.py           REST + WebSocket API
│   │   ├── bus.py            MQTT client, local-first with public fallback
│   │   ├── runtime.py        ingest pipeline, live state, schedule actuation
│   │   ├── tariff.py         WAPDA progressive slab engine
│   │   ├── rules.py          overload cutoff, appliance-left-on, consumption step
│   │   ├── db.py             SQLite storage
│   │   ├── config.py         config.json loader
│   │   └── schemas.py        telemetry + alert value objects
│   ├── tests/                pytest: tariff, rules, wire contract
│   ├── config.json           tariff slabs, taxes, thresholds, broker list
│   └── requirements.txt
├── firmware/
│   ├── sketch.ino            ESP32 node (Wokwi-ready; the name is required)
│   ├── diagram.json          two pots -> ADC, two relay modules
│   ├── libraries.txt         PubSubClient + ArduinoJson
│   ├── wokwi-project.txt     what to click once it is open
│   └── simulator/publish.py  Python stand-in for the node
└── src/                      React + TypeScript dashboard
```

## Architecture

```
CT clamps ──> ESP32 ──> MQTT solarsync/telemetry ──> FastAPI ──> SQLite
                ▲                                       │
                │                                       ├──> tariff engine (PKR)
                └──── MQTT solarsync/cmd <── dashboard ─┴──> rules engine (alerts)
                                            ▲
                                      WebSocket /ws
```

Two message paths share one broker: telemetry flows node → backend → dashboard
every second, commands flow dashboard → backend → node on demand. The backend
never blocks on the broker — if it is unreachable the REST and WebSocket API keep
serving and reconnect in the background.

---

## Setup

### 1. Backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --port 8000
```

That is the single command that starts it: `uvicorn app.main:app --port 8000`.
Add `--reload` while editing. Interactive API docs at <http://127.0.0.1:8000/docs>.

### 2. Frontend

Open a second terminal in the repository root.

```bash
npm ci
npm run dev -- --host 127.0.0.1
```

Vite serves the live dashboard at <http://127.0.0.1:5173/?live> with the command above. It calls the backend at `http://127.0.0.1:8000`
by default; override with `VITE_API_BASE=http://host:port npm run dev`.

### 3. Choose a node

For the Python simulator, open another terminal in the repository root and activate the backend environment with `source backend/.venv/bin/activate`.

**Simulator** (no Wokwi, fastest loop):

```bash
python firmware/simulator/publish.py --scenario cycle
```

Uses the same venv as the backend, or `pip install -r firmware/simulator/requirements.txt`.

**Wokwi** (the real firmware): open `firmware/` in Wokwi. It loads
`sketch.ino` + `diagram.json` + `libraries.txt`; press Start. Details in
`firmware/wokwi-project.txt`.

### 4. MQTT broker

The backend probes `127.0.0.1:1883` first, then `broker.hivemq.com:1883`. Nothing
to configure if HiveMQ is reachable. For a fully offline demo:

```bash
sudo apt install mosquitto          # once
mosquitto -p 1883
```

Restart the backend afterwards so it re-probes localhost.

> The HiveMQ public broker is unauthenticated and world-readable. Anyone on the
> same topic name can see the telemetry and drive the relays. Fine for a lab
> demo, not for a house.

---

## Demo scenarios

`firmware/simulator/publish.py --scenario <name>`:

| Scenario | What it does | What to point at |
|----------|--------------|------------------|
| `surplus` | solar 0–3.4 kW curve, load ~2.1 kW | grid line pinned at zero, solar above load |
| `cloud` | two cloud banks cut generation, load steady | grid line lifts as solar drops, PKR counter accelerates |
| `overload` | load ramps past the threshold and stays | banner, relays cut, `OVERLOAD_TRIP` in the alert feed |
| `cycle` | all three, 45 s each | unattended demo |

Other flags: `--rate`, `--duration`, `--broker host:port`, `--seed`, `--quiet`.

---

## Cost model — read this before quoting a number

`backend/config.json` holds the slab table, fixed charge and each tax as separate
editable fields. **The rates shipped in that file are placeholders**, flagged
`"verified": false`, and the dashboard renders a `TARIFF UNVERIFIED` warning
whenever that flag is false. Replace the numbers from a current WAPDA bill, then
set `"verified": true`.

Arithmetic: energy is priced progressively (each unit at its own slab's rate), so
the live counter has to know the month-to-date unit position to pick the marginal
rate. The counter adds `cost(units + Δ) − cost(units)` per sample, which prices a
slab boundary crossing correctly instead of charging the whole delta at the old
rate. Taxes are applied to the energy charge only; the fixed charge is not taxed.

Only **grid import** is billed — solar is free at the point of use. The same
engine prices the solar offset, i.e. the rupees that were not spent.

## Rules

| Rule | Trigger | Action |
|------|---------|--------|
| `OVERLOAD_TRIP` | load > `overload_w` for `overload_hold_s` | both relays off, latched until cleared |
| `APPLIANCE_LEFT_ON` | load > `appliance_on_w` for `appliance_on_hold_s` | warning |
| `CONSUMPTION_STEP` | load jumps by > `step_w` between samples | warning |

The hold window exists so motor inrush does not cut the house. Alerts are
de-duplicated by code with a cooldown. Thresholds are editable from the dashboard
(`PUT /api/threshold`) and persisted in `config.json` defaults.

Schedules are daily time windows per relay (`start_min`, `end_min`, `days`), and
actuation is edge-triggered: a manual override survives until the next window
boundary instead of being stomped every second. A latched overload trip blocks
scheduling from re-energising anything.

---

## API

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/state` | full live snapshot |
| GET | `/api/history?window=300&bucket=5` | range query, optional downsampling |
| POST | `/api/relay` | `{"relay": 1, "state": true}` |
| GET/POST | `/api/schedules` | list / create |
| PUT/DELETE | `/api/schedules/{id}` | update / delete |
| GET/PUT | `/api/threshold` | read / update rule thresholds |
| POST | `/api/rules/reset` | clear a latched overload trip |
| GET | `/api/alerts?limit=50` | alert feed |
| POST | `/api/alerts/clear` | empty the feed |
| GET | `/api/tariff` | active slab table + `verified` flag |
| GET | `/api/health` | liveness + broker status (`/health` is an alias) |
| WS | `/ws` | snapshot on connect, then a `tick` per packet |

### MQTT

- `solarsync/telemetry` — node → backend, 1 Hz
- `solarsync/cmd` — backend → node, `{"relay": 1, "state": true}`

Telemetry payload:

```json
{"solar_w": 2410.0, "load_w": 1830.0, "grid_w": 0.0,
 "v_rms": 219.4, "relay_1": true, "relay_2": false, "ts": 1791234567890}
```

`grid_w` is `max(0, load_w - solar_w)`; the backend derives it if the node omits it.

---

## Tests

```bash
cd backend && source .venv/bin/activate && pytest
```

Covers progressive slab arithmetic, boundary crossings, marginal rate selection,
tax application, incremental-cost reconstruction, slab table validation, overload
debounce/latch/reset, appliance-left-on, consumption step, cooldown de-duplication
and grid derivation.

The contract tests check the MQTT sketch payloads and relay commands. The QEMU integration tests exercise the separate C++ program under `controller/`. To compile that program, follow the [ESP32-S3 lab guide](esp32-lab.md).

## Design system

The live dashboard uses a **Linear**-inspired design system.

- Canvas `#08090A`; panels `rgba(255,255,255,0.02)` over it; elevated `#191A1B`.
- Borders are always semi-transparent white — `rgba(255,255,255,0.05)` to `0.12` —
  never solid dark. Elevation is luminance stepping, not shadow.
- Text `#F7F8F8` / `#D0D6E0` / `#8A8F98` / `#62666D`. Inter with `cv01`, `ss03`
  enabled, weights 400 / 510 / 590, negative tracking on display sizes.
- Accent indigo `#5E6AD2` / `#7170FF`, used only on interactive elements.
- Radii 6 px (controls), 8 px (cards), 12 px (panels), pill for chips.

Three deviations, all deliberate and noted in `src/live.css`:

1. **Fonts.** Linear licenses Universal/Berkeley Mono. Inter and JetBrains Mono
   stand in for the same two roles.
2. **Series colours.** Linear is achromatic plus one accent, but a three-series
   power chart needs three hues: solar `#10B981` (the system's success green),
   grid `#7170FF` (the accent), load `#F7F8F8` (primary white).
3. **Warning / danger.** Linear defines only success. A safety system needs both,
   so `#F5B544` and `#F2555A` are added at the same saturation.

Alert and warning states tint the banner and panel borders only — repainting
every surface red would bury the data the warning is about.

## Known limits

- No auth, no user system: it is a localhost lab demo and binds to `127.0.0.1`.
- The node's `v_rms` is a configured nominal with a load-dependent sag, because
  the proposal specifies two ADC channels. A ZMPT101B on a third channel would
  replace it without changing the telemetry schema.
- Cost is integrated at 1 Hz from `grid_w`; a dropped packet is treated as 1 s of
  the last known draw.
- Schedules actuate relays, not inverters — "switching loads between sources" is
  implemented as load shedding/scheduling, which is what two relays can do.
