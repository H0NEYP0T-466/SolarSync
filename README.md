# SolarSync

SolarSync simulates a home switching between solar, battery and WAPDA power. Change the weather or appliance load to see how C++ firmware running on an ESP32-S3 in QEMU controls each virtual relay.

[Project documentation (PDF)](docs/SolarSync-Project-Documentation.pdf) · [Presentation (PowerPoint)](docs/SolarSync-Presentation.pptx)

## ESP32-S3 classroom lab

To run the controller and dashboard together on x86-64 Linux, clone the repository and start the lab.

```bash
git clone https://github.com/H0NEYP0T-466/SolarSync.git
cd SolarSync
npm run lab
```

Open <http://127.0.0.1:8765/>. The green **ESP32-S3** label under the house indicates a firmware reply. Use one simulator tab. Press Ctrl+C in the terminal to stop the lab. First setup requires network access, x86-64 Linux, Bash, curl, tar, xz, Node 22.23+, npm and Python 3.12+ with venv. The installer pins Espressif QEMU, the Xtensa cross-compiler and their checksums in `scripts/install-controller.sh`. The library helper targets Arch Linux. Other Linux distributions may require their own QEMU runtime libraries.

**SolarSync.html** is an independent browser-only backup. The Vite development server also uses the browser model. Neither launches firmware. Use **npm run lab** for the IoT presentation.

### Where the decisions happen

```text
React house  <-- WebSocket -->  FastAPI  <-- virtual UART0 -->  ESP32-S3 in QEMU
                                   |
                              SQLite archive
```

- The house supplies sunlight, scheduled appliance requests, stored energy, power limits and faults. Each simulated minute, FastAPI validates and serializes a new frame. While paused, the dashboard still polls the board and responds to controls.
- [C++ firmware](controller/src/main.cpp) runs on the emulated Xtensa processor. It selects Solar, Battery, Hybrid, WAPDA, Idle or Blackout and sets a seven-bit relay mask. The six appliance groups and custom load are virtual. QEMU loads the ELF directly into memory using a small startup routine. This is a bare-metal lab target, with no Arduino runtime, physical relay pins, wireless link or cloud service.
- [FastAPI](backend/app/controller.py) checks each response against the frame number, records it in `backend/controller.sqlite3` and returns it to React. Between requests, FastAPI suspends the polling QEMU process to save CPU. The process is resumed for each UART exchange.
- [The browser](src/useSimulation.ts) applies these decisions, integrates battery energy and records the reports. If the board disconnects, the house displays **Offline**, opens all virtual relays and keeps the environmental controls usable. The running clock continues and unmet demand is counted. No browser fallback makes live decisions. The separate forecast charts use the browser reference model.
- **Hardware** shows the current process ID, measured UART latency, sequence number, actual serial frames and relay outputs. For example, `OUT 2 47 1960 0 228 0 Hybrid` means frame 2, mask 47, load 1,960 W, grid 0 W, battery discharge 228 W and charge 0 W. From the least significant bit, the mask represents fridge, fans, lights, TV, iron, AC and custom load.
- To verify persistence, open the SQLite file and run `SELECT id, source, load_w, grid_w, uart_ms, response FROM telemetry ORDER BY id DESC LIMIT 10;`. This archive includes heartbeat frames. Energy reports count simulated minutes, not packet totals.
- `npm run test:lab` rebuilds the firmware and runs both test suites after setup. The integration tests use temporary SQLite databases and separate emulator processes.

### Terminal monitor

Keep the terminal running `npm run lab` visible beside the browser. It prints decisions from verified UART replies. TIME is the simulated clock, PV is available solar power, HOME is delivered load, GRID is WAPDA draw, SOC is battery charge percentage and UART is round-trip time. Charge means power entering the battery. Supply means power leaving it. Repeated paused readings are hidden and fast runs sample regular rows while retaining source and relay changes. All accepted frames still go to SQLite. Run `NO_COLOR=1 npm run lab` for plain text.

### Demonstrate controller ownership

Pause the clock at 10 AM. Enable the AC, open **Hardware** and point out the Hybrid reply. Click **Stop ESP32**. Return to **Simulation**, change the weather to Cloudy and show that the sunlight reading changes while the relays stay open. Go back to **Hardware** and click **Start ESP32**. Point out the new process ID and WAPDA reply. This demonstrates that the emulated chip is making the decision. Restore Sunny and turn off the AC before the walkthrough below.

### Presentation walkthrough

1. Start with Reset, confirm and pause. At 10 AM the 2 kW array offers 1,732 W. The house draws 460 W and 1,000 W goes to the battery. Toggle the fans to show the change in power and rotation. Powered fans rotate by default, including when the simulation clock is paused. Settings lets you disable ceiling fan rotation independently of energy and airflow effects, which follow reduced motion on startup.
2. Turn on the AC. Demand rises to 1,960 W and the battery supplies the 228 W shortfall. Select **Cloudy**. With just 520 W available from solar and a 1,000 W battery limit, the controller transfers the house to WAPDA.
3. Click **Grid on** to simulate a power cut. The AC is suspended and the remaining 460 W fits on solar. Go to midnight to show battery operation. On **Hardware**, simulate a sensor fault during the outage to disconnect all loads. Restore the sensor and grid. The history icon shows each transition.
4. Restore sunny weather and switch off the AC. In **Automation**, enable the iron's 11 AM to 1 PM window and the overnight lights schedule. Set priority and reserve to compare strategies.
5. Click **Run 24 hours** under **Analytics** to simulate a day, including while paused. The lab sends 1,440 separate UART requests and shows progress. Toggle chart legends, compare the next day's forecast and review **Reports**. Download the daily CSV before a reset.

### Control and measurement model

- One real minute equals one simulated hour by default. The running simulation continues across tabs inside the app. Each minute of simulated runtime advances the battery and integrates watts into kWh. Dragging the clock changes the scenario instantly without billing, charging or discharging the skipped hours.
- Available PV power follows a sine curve from 6 AM to 6 PM, scaled by weather. Solar covers the load first. Surplus charges a 4 kWh battery, initially 60% full. Charge and discharge are each limited to 1 kW, at 95% efficiency per direction. The default reserve is 20%. Excess power is curtailed. No export or startup surge is modeled.
- If solar and usable storage cannot meet demand, WAPDA supplies the whole load. Disconnecting the battery in Automation restores the two-source demonstration. A sensor fault isolates PV and storage. With a grid outage or a home limit, devices are admitted in priority order if they fit. Each appliance group and the custom load are indivisible. The controller retries suspended loads automatically.
- Data persists in the browser's IndexedDB where available. Each browser profile and origin can have separate data. Simulation time stops while the app is closed. The simulator keeps the latest 1,440 minute readings, 200 events and 30 runtime days. Use one open simulator window for a consistent history. Reset clears the local simulation.
- Charts project the current conditions and recurring schedules forward using the browser reference model. Monthly estimates simulate 30 days with battery carryover. The example rate of 40 PKR per kWh is editable and applies to all displayed periods. Savings use delivered energy, excluding suspended demand. These estimates omit taxes and slabs.
- In browser-only mode **Hardware** displays virtual sensor readings, relay decisions and a local packet preview. Current readings assume 230 V and unity power factor. In the Vite development app, **Connect monitor** also reads the separate FastAPI feed over WebSocket or REST. The two physical relay states belong to that feed. The optional MQTT path is independent from the QEMU lab.

### Development

Use Node 22.23 or newer and run `npm ci` then `npm run dev`. Open <http://127.0.0.1:5173/>. Run `npm test` to check the model, `npm run build` to build the web app, and `npm run presentation` to regenerate the standalone HTML after edits.

## Live hardware dashboard

Open <http://127.0.0.1:5173/?live> for the original dashboard. This separate mode communicates with the backend and controls two appliance relays. The classroom simulator never sends commands to the board. The rest of this guide covers live mode.

Source-aware smart energy management for hybrid solar/grid homes.

Measures solar generation and household load on separate channels, shows both live
against the grid draw, prices consumption in PKR through WAPDA slab tariffs,
switches two loads, schedules them into the solar-surplus window, cuts the load on
overload, and raises alerts on anomalous consumption.

**LGU IoT Lab** — M. Fezan (FALL-23BSCS-466, backend/control/integration),
Shoaib Rafiq (FALL-23BSCS-479, firmware/Wokwi), Umer Malik (FALL-23BSCS-628,
dashboard/visualization/alerts).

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

```bash
npm install
npm run dev
```

Vite serves the live dashboard at <http://127.0.0.1:5173/?live> (it binds `0.0.0.0`, so `localhost:5173`
works too). It calls the backend at `http://127.0.0.1:8000`
by default; override with `VITE_API_BASE=http://host:port npm run dev`.

> If you get a blank page, check the URL: the dashboard is on **:5173**, not on
> the backend's **:8000**. On this machine `localhost` resolves to `::1` only,
> which is why `vite.config.ts` pins the dev server to `0.0.0.0` — without it the
> browser hits `ERR_CONNECTION_REFUSED` and renders nothing.

### 3. Node — pick one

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

`tests/test_contract.py` pins the wire contract: the literal JSON strings the
ESP32 sketch emits are parsed here, the pre-NTP `ts: 0` fallback is checked, and
the relay command shape is asserted against what `onCommand()` expects. The
sketch itself is not compiled by this suite -- there is no ESP32 toolchain in the
repo -- so this guards the interface, not the C++.

`tests/test_contract.py` pins the wire contract: the literal JSON strings the
ESP32 sketch emits are parsed here, the pre-NTP `ts: 0` fallback is checked, and
the relay command shape is asserted against what `onCommand()` expects. The
sketch itself is not compiled by this suite -- there is no ESP32 toolchain in the
repo -- so this guards the interface, not the C++.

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
