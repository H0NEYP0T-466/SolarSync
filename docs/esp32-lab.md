# ESP32-S3 classroom lab

To run the controller and dashboard together on x86-64 Linux, clone the repository and start the lab.

```bash
git clone https://github.com/H0NEYP0T-466/SolarSync.git
cd SolarSync
npm run lab
```

Open <http://127.0.0.1:8765/>. The green **ESP32-S3** label under the house indicates a firmware reply. Use one simulator tab. Press Ctrl+C in the terminal to stop the lab. First setup requires network access, x86-64 Linux, Bash, curl, tar, xz, Node 22.23+, npm and Python 3.12+ with venv. The installer pins Espressif QEMU, the Xtensa cross-compiler and their checksums in `scripts/install-controller.sh`. The library helper targets Arch Linux. Other Linux distributions may require their own QEMU runtime libraries.

**SolarSync.html** is an independent browser-only backup. The Vite development server also uses the browser model. Neither launches firmware. Use **npm run lab** for the IoT presentation.

## Where the decisions happen

```text
React house  <-- WebSocket -->  FastAPI  <-- virtual UART0 -->  ESP32-S3 in QEMU
                                   |
                              SQLite archive
```

- The house supplies sunlight, scheduled appliance requests, stored energy, power limits and faults. Each simulated minute, FastAPI validates and serializes a new frame. While paused, the dashboard still polls the board and responds to controls.
- [C++ firmware](../controller/src/main.cpp) runs on the emulated Xtensa processor. It selects Solar, Battery, Hybrid, WAPDA, Idle or Blackout and sets a seven-bit relay mask. The six appliance groups and custom load are virtual. QEMU loads the ELF directly into memory using a small startup routine. This is a bare-metal lab target, with no Arduino runtime, physical relay pins, wireless link or cloud service.
- [FastAPI](../backend/app/controller.py) checks each response against the frame number, records it in `backend/controller.sqlite3` and returns it to React. Between requests, FastAPI suspends the polling QEMU process to save CPU. The process is resumed for each UART exchange.
- [The browser](../src/useSimulation.ts) applies these decisions, integrates battery energy and records the reports. If the board disconnects, the house displays **Offline**, opens all virtual relays and keeps the environmental controls usable. The running clock continues and unmet demand is counted. No browser fallback makes live decisions. The separate forecast charts use the browser reference model.
- **Hardware** shows the current process ID, measured UART latency, sequence number, actual serial frames and relay outputs. For example, `OUT 2 47 1960 0 228 0 Hybrid` means frame 2, mask 47, load 1,960 W, grid 0 W, battery discharge 228 W and charge 0 W. From the least significant bit, the mask represents fridge, fans, lights, TV, iron, AC and custom load.
- To verify persistence, open the SQLite file and run `SELECT id, source, load_w, grid_w, uart_ms, response FROM telemetry ORDER BY id DESC LIMIT 10;`. This archive includes heartbeat frames. Energy reports count simulated minutes, not packet totals.
- `npm run test:lab` rebuilds the firmware and runs both test suites after setup. The integration tests use temporary SQLite databases and separate emulator processes.

## Terminal monitor

Keep the terminal running `npm run lab` visible beside the browser. It prints decisions from verified UART replies. TIME is the simulated clock, PV is available solar power, HOME is delivered load, GRID is WAPDA draw, SOC is battery charge percentage and UART is round-trip time. Charge means power entering the battery. Supply means power leaving it. Repeated paused readings are hidden and fast runs sample regular rows while retaining source and relay changes. All accepted frames still go to SQLite. Run `NO_COLOR=1 npm run lab` for plain text.

## Demonstrate controller ownership

Pause the clock at 10 AM. Enable the AC, open **Hardware** and point out the Hybrid reply. Click **Stop ESP32**. Return to **Simulation**, change the weather to Cloudy and show that the sunlight reading changes while the relays stay open. Go back to **Hardware** and click **Start ESP32**. Point out the new process ID and WAPDA reply. This demonstrates that the emulated chip is making the decision. Restore Sunny and turn off the AC before the walkthrough below.

## Presentation walkthrough

1. Start with Reset, confirm and pause. At 10 AM the 2 kW array offers 1,732 W. The house draws 460 W and 1,000 W goes to the battery. Toggle the fans to show the change in power and rotation. Powered fans rotate by default, including when the simulation clock is paused. Settings lets you disable ceiling fan rotation independently of energy and airflow effects, which follow reduced motion on startup.
2. Turn on the AC. Demand rises to 1,960 W and the battery supplies the 228 W shortfall. Select **Cloudy**. With just 520 W available from solar and a 1,000 W battery limit, the controller transfers the house to WAPDA.
3. Click **Grid on** to simulate a power cut. The AC is suspended and the remaining 460 W fits on solar. Go to midnight to show battery operation. On **Hardware**, simulate a sensor fault during the outage to disconnect all loads. Restore the sensor and grid. The history icon shows each transition.
4. Restore sunny weather and switch off the AC. In **Automation**, enable the iron's 11 AM to 1 PM window and the overnight lights schedule. Set priority and reserve to compare strategies.
5. Click **Run 24 hours** under **Analytics** to simulate a day, including while paused. The lab sends 1,440 separate UART requests and shows progress. Toggle chart legends, compare the next day's forecast and review **Reports**. Download the daily CSV before a reset.

## Control and measurement model

- One real minute equals one simulated hour by default. The running simulation continues across tabs inside the app. Each minute of simulated runtime advances the battery and integrates watts into kWh. Dragging the clock changes the scenario instantly without billing, charging or discharging the skipped hours.
- Available PV power follows a sine curve from 6 AM to 6 PM, scaled by weather. Solar covers the load first. Surplus charges a 4 kWh battery, initially 60% full. Charge and discharge are each limited to 1 kW, at 95% efficiency per direction. The default reserve is 20%. Excess power is curtailed. No export or startup surge is modeled.
- If solar and usable storage cannot meet demand, WAPDA supplies the whole load. Disconnecting the battery in Automation restores the two-source demonstration. A sensor fault isolates PV and storage. With a grid outage or a home limit, devices are admitted in priority order if they fit. Each appliance group and the custom load are indivisible. The controller retries suspended loads automatically.
- Data persists in the browser's IndexedDB where available. Each browser profile and origin can have separate data. Simulation time stops while the app is closed. The simulator keeps the latest 1,440 minute readings, 200 events and 30 runtime days. Use one open simulator window for a consistent history. Reset clears the local simulation.
- Charts project the current conditions and recurring schedules forward using the browser reference model. Monthly estimates simulate 30 days with battery carryover. The example rate of 40 PKR per kWh is editable and applies to all displayed periods. Savings use delivered energy, excluding suspended demand. These estimates omit taxes and slabs.
- In browser-only mode **Hardware** displays virtual sensor readings, relay decisions and a local packet preview. Current readings assume 230 V and unity power factor. In the Vite development app, **Connect monitor** also reads the separate FastAPI feed over WebSocket or REST. The two physical relay states belong to that feed. The optional MQTT path is independent from the QEMU lab.

## Development

Use Node 22.23 or newer and run `npm ci` then `npm run dev`. Open <http://127.0.0.1:5173/>. Run `npm test` to check the model, `npm run build` to build the web app, and `npm run presentation` to regenerate the standalone HTML after edits.
