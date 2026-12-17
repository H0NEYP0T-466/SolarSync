# SolarSync

<p align="center">
  <a href="LICENSE"><img alt="GitHub License" src="https://img.shields.io/github/license/H0NEYP0T-466/SolarSync?style=for-the-badge&amp;color=brightgreen"/></a>
  <a href="https://github.com/H0NEYP0T-466/SolarSync/stargazers"><img alt="GitHub Stars" src="https://img.shields.io/github/stars/H0NEYP0T-466/SolarSync?style=for-the-badge&amp;color=yellow"/></a>
  <a href="https://github.com/H0NEYP0T-466/SolarSync/forks"><img alt="GitHub Forks" src="https://img.shields.io/github/forks/H0NEYP0T-466/SolarSync?style=for-the-badge&amp;color=blue"/></a>
  <a href="https://github.com/H0NEYP0T-466/SolarSync/issues"><img alt="GitHub Issues" src="https://img.shields.io/github/issues/H0NEYP0T-466/SolarSync?style=for-the-badge&amp;color=red"/></a>
  <a href="https://github.com/H0NEYP0T-466/SolarSync/pulls"><img alt="GitHub Pull Requests" src="https://img.shields.io/github/issues-pr/H0NEYP0T-466/SolarSync?style=for-the-badge&amp;color=orange"/></a>
  <a href="CONTRIBUTING.md"><img alt="Contributions Welcome" src="https://img.shields.io/badge/Contributions-Welcome-brightgreen?style=for-the-badge"/></a>
  <br/>
  <a href="https://github.com/H0NEYP0T-466/SolarSync/commits/main"><img alt="Last Commit" src="https://img.shields.io/github/last-commit/H0NEYP0T-466/SolarSync?style=for-the-badge&amp;color=purple"/></a>
  <a href="https://github.com/H0NEYP0T-466/SolarSync/pulse"><img alt="Commit Activity" src="https://img.shields.io/github/commit-activity/m/H0NEYP0T-466/SolarSync?style=for-the-badge&amp;color=teal"/></a>
  <a href="https://github.com/H0NEYP0T-466/SolarSync"><img alt="Repo Size" src="https://img.shields.io/github/repo-size/H0NEYP0T-466/SolarSync?style=for-the-badge&amp;color=blueviolet"/></a>
  <a href="https://github.com/H0NEYP0T-466/SolarSync"><img alt="Code Size" src="https://img.shields.io/github/languages/code-size/H0NEYP0T-466/SolarSync?style=for-the-badge&amp;color=indigo"/></a>
  <a href="https://github.com/H0NEYP0T-466/SolarSync"><img alt="Top Language" src="https://img.shields.io/github/languages/top/H0NEYP0T-466/SolarSync?style=for-the-badge&amp;color=critical"/></a>
  <a href="https://github.com/H0NEYP0T-466/SolarSync"><img alt="Languages Count" src="https://img.shields.io/github/languages/count/H0NEYP0T-466/SolarSync?style=for-the-badge&amp;color=success"/></a>
  <br/>
  <a href="docs/SolarSync-Project-Documentation.pdf"><img alt="Documentation" src="https://img.shields.io/badge/Docs-Available-green?style=for-the-badge&amp;logo=readthedocs&amp;logoColor=white"/></a>
  <a href="LICENSE"><img alt="Open Source Love" src="https://img.shields.io/badge/Open%20Source-%E2%9D%A4-red?style=for-the-badge"/></a>
</p>

IoT home energy simulator with ESP32-S3 firmware in QEMU, FastAPI and a React dashboard for solar, battery and WAPDA switching.

At 10 AM, the panels produce **1,732 W**. Turn on the air conditioner and the house needs **1,960 W**. The battery supplies the missing **228 W**. Change the weather to Cloudy and watch the controller transfer the house to WAPDA, the utility grid.

![SolarSync dashboard at 10 AM showing Hybrid mode, a 60% battery and five active appliance groups](docs/simulation.png)

**IoT Lab team** · M. Fezan (466), Shoaib Rafiq (479), Umer Malik (628), Muhammad Zain (530) and Hammad Hanif (469)

## 🔗 Links

[Browser demo download](https://github.com/H0NEYP0T-466/SolarSync/raw/refs/heads/main/SolarSync.html) · [Project report (PDF)](docs/SolarSync-Project-Documentation.pdf) · [Presentation (PPTX)](docs/SolarSync-Presentation.pptx) · [Lab guide](docs/esp32-lab.md) · [Issues](https://github.com/H0NEYP0T-466/SolarSync/issues) · [Contributing](CONTRIBUTING.md)

## 📑 Table of Contents

[Installation](#installation) · [Usage Examples](#usage) · [Features](#features) · [Folder Structure](#structure) · [Submodules](#submodules) · [Contributing](#contributing) · [License](#license) · [Security](#security) · [Code of Conduct](#conduct) · [Tech Stack](#stack) · [Dependencies & Packages](#packages)

<a name="installation"></a>
## 🚀 Installation

| Mode | What you need | Where decisions run |
| --- | --- | --- |
| ESP32-S3 lab | x86-64 Linux, Node.js 22.23+, npm, Python 3.12+ with venv, Bash, curl, tar and xz | C++ firmware on an emulated ESP32-S3 |
| Browser demo | Download [SolarSync.html](SolarSync.html) and open it locally in a modern browser | TypeScript model in the browser |
| [MQTT dashboard](docs/mqtt-dashboard.md) | FastAPI, Vite, an MQTT broker and a Wokwi node or Python publisher | Separate two-relay application |

### Start the ESP32-S3 lab

```bash
git clone https://github.com/H0NEYP0T-466/SolarSync.git
cd SolarSync
npm run lab
```

The first run needs internet access to download missing packages and the [pinned QEMU and Xtensa tools](scripts/install-controller.sh). The library helper targets Arch Linux. Other distributions may need additional QEMU runtime libraries.

Open [127.0.0.1:8765](http://127.0.0.1:8765/) in one tab. Check the **ESP32-S3** indicator below the house and the serial monitor under **Hardware**. Keep the terminal visible to follow source changes. Press Ctrl+C to stop FastAPI and QEMU.

<a name="usage"></a>
## ⚡ Usage Examples

### Reproduce the switching experiment

Reset and pause at 10 AM. Apply each change in order with the default 2 kW array and 60% battery charge.

| Action | Solar available | House receives | Source | What changes |
| --- | ---: | ---: | --- | --- |
| Start with sunny weather | 1,732 W | 460 W | Solar | The battery charges at 1,000 W. |
| Turn on the AC | 1,732 W | 1,960 W | Hybrid | The battery supplies 228 W. |
| Select Cloudy | 520 W | 1,960 W | WAPDA | The grid supplies the full load. |
| Click **Grid on** to disconnect WAPDA | 520 W | 460 W | Solar | The controller suspends the AC and charges at 60 W. |
| Move to midnight | 0 W | 460 W | Battery | Storage powers the four remaining groups. |

Under **Hardware**, click **Stop ESP32**. All virtual relays open and the status changes to **Offline**. Change the weather, then click **Start ESP32**. The new QEMU process receives the current readings and returns a fresh decision.

### Trace a firmware decision

```text
React house  <-- WebSocket -->  FastAPI  <-- UART0 -->  ESP32-S3 in QEMU
                                   |
                                SQLite
```

The [backend](backend/app/controller.py) validates readings at `/controller/ws` and sends a numbered serial frame. The [firmware](controller/src/main.cpp) chooses the relays and power source. Here is the reply from the AC example in the report.

```text
OUT 4 47 1960 0 228 0 Hybrid
```

Frame 4 returns relay mask 47 (`0101111`), 1,960 W delivered, 0 W from the grid, 228 W discharged and 0 W charged. [The lab guide](docs/esp32-lab.md) explains the bit order and how to query the SQLite archive.

### Compare a full day

Reset again, pause and choose **Analytics → Run 24 hours**. Export the daily CSV from **Reports**. With a constant 460 W load and sunny weather, the recorded run delivered **11.040 kWh**. Direct solar contributed 4.918 kWh, the battery 3.040 kWh and WAPDA 3.082 kWh. The battery reached its reserve overnight, so the house needed grid power despite the daytime surplus.

<a name="features"></a>
## ✨ Features

| Feature | What you can change or inspect |
| --- | --- |
| Day and night | One real minute advances the clock by one hour. Compare Sunny, Hazy and Cloudy weather. |
| Household loads | Switch six appliance groups, including animated ceiling fans, or add up to 4 kW in 50 W steps. |
| Battery and priorities | Set the reserve, schedule appliances across midnight and see which loads stay on during outages. |
| Fault simulation | Disconnect the grid, isolate storage, simulate a faulty solar sensor or restart the emulated processor. |
| Monitoring | Inspect serial frames, relay bits, terminal decisions, latency and SQLite records. |
| Reporting | Review minute readings, download daily CSVs and compare a 30-day browser forecast. The editable flat rate excludes slabs and taxes. |

<a name="structure"></a>
## 📂 Folder Structure

```text
SolarSync/
├── .github/          Issue forms and pull request template
├── backend/
│   ├── app/          FastAPI, UART bridge, terminal feed and MQTT services
│   └── tests/        Python tests, including QEMU integration
├── controller/src/   ESP32-S3 firmware and startup assembly
├── docs/             Lab guides, screenshots, project PDF and slides
├── firmware/         Wokwi sketch, circuit and Python MQTT publisher
├── public/           Application icon
├── scripts/          Toolchain setup, firmware build and demo packaging
├── src/              React house, TypeScript model and dashboards
├── tests/            Node.js model tests
└── SolarSync.html    Standalone browser demo
```

<a name="submodules"></a>
## 📦 Submodules

SolarSync has no Git submodules. The lab installer downloads the emulator and compiler into the ignored `.tools/` directory.

<a name="contributing"></a>
## 🤝 Contributing

See the [contribution guide](CONTRIBUTING.md) for setup, code style and test commands. [Report a bug](https://github.com/H0NEYP0T-466/SolarSync/issues/new?template=bug_report.yml) or [propose a feature](https://github.com/H0NEYP0T-466/SolarSync/issues/new?template=feature_request.yml).

<a name="license"></a>
## 📜 License

[MIT License](LICENSE) © 2026 M. Fezan, Shoaib Rafiq and Umer Malik.

<a name="security"></a>
## 🛡 Security

Use the [security policy](SECURITY.md) to report vulnerabilities privately. Keep the lab local and use simulated data on public MQTT brokers.

<a name="conduct"></a>
## 📏 Code of Conduct

Participation follows the [Contributor Covenant v2.1](CODE_OF_CONDUCT.md).

<a name="stack"></a>
## 🛠 Tech Stack

### Languages

![TypeScript](https://img.shields.io/badge/TypeScript-173957?style=for-the-badge) ![JavaScript](https://img.shields.io/badge/JavaScript-173957?style=for-the-badge) ![Python](https://img.shields.io/badge/Python-173957?style=for-the-badge) ![C++](https://img.shields.io/badge/C%2B%2B-173957?style=for-the-badge) ![Xtensa assembly](https://img.shields.io/badge/Xtensa%20assembly-173957?style=for-the-badge) ![HTML](https://img.shields.io/badge/HTML-173957?style=for-the-badge) ![CSS](https://img.shields.io/badge/CSS-173957?style=for-the-badge) ![Bash](https://img.shields.io/badge/Bash-173957?style=for-the-badge) ![SQL](https://img.shields.io/badge/SQL-173957?style=for-the-badge)

### Frameworks & Libraries

![React](https://img.shields.io/badge/React-106A93?style=for-the-badge) ![FastAPI](https://img.shields.io/badge/FastAPI-106A93?style=for-the-badge) ![Pydantic](https://img.shields.io/badge/Pydantic-106A93?style=for-the-badge) ![Uvicorn](https://img.shields.io/badge/Uvicorn-106A93?style=for-the-badge) ![Recharts](https://img.shields.io/badge/Recharts-106A93?style=for-the-badge) ![Lucide](https://img.shields.io/badge/Lucide-106A93?style=for-the-badge) ![WebSocket](https://img.shields.io/badge/WebSocket-106A93?style=for-the-badge) ![MQTT](https://img.shields.io/badge/MQTT-106A93?style=for-the-badge)

### Databases

![SQLite](https://img.shields.io/badge/SQLite-36538A?style=for-the-badge) ![IndexedDB](https://img.shields.io/badge/IndexedDB-36538A?style=for-the-badge)

### DevOps / CI / Tools

![Git](https://img.shields.io/badge/Git-544788?style=for-the-badge) ![Node.js](https://img.shields.io/badge/Node.js-544788?style=for-the-badge) ![npm](https://img.shields.io/badge/npm-544788?style=for-the-badge) ![Vite](https://img.shields.io/badge/Vite-544788?style=for-the-badge) ![Oxlint](https://img.shields.io/badge/Oxlint-544788?style=for-the-badge) ![pytest](https://img.shields.io/badge/pytest-544788?style=for-the-badge) ![Espressif QEMU](https://img.shields.io/badge/Espressif%20QEMU-544788?style=for-the-badge) ![Xtensa GCC](https://img.shields.io/badge/Xtensa%20GCC-544788?style=for-the-badge) ![Wokwi](https://img.shields.io/badge/Wokwi-544788?style=for-the-badge) ![Arduino](https://img.shields.io/badge/Arduino-544788?style=for-the-badge)

### Cloud / Hosting

![Localhost](https://img.shields.io/badge/Localhost-356472?style=for-the-badge) ![GitHub](https://img.shields.io/badge/GitHub-356472?style=for-the-badge) ![HiveMQ (optional)](https://img.shields.io/badge/HiveMQ%20%28optional%29-356472?style=for-the-badge)

The lab runs locally. The separate MQTT dashboard can use a local broker or the public HiveMQ broker.

<a name="packages"></a>
## 📦 Dependencies & Packages

The npm badges show resolved versions from [package-lock.json](package-lock.json) for every direct dependency in [package.json](package.json). Python badges show the minimum versions declared in [backend/requirements.txt](backend/requirements.txt). Each package badge links to its registry.

<details>
<summary><strong>Runtime Dependencies</strong></summary>

**React dashboard**

[![@fontsource-variable/inter 5.3.0](https://img.shields.io/badge/%40fontsource--variable%2Finter-5.3.0-155995?style=for-the-badge)](https://www.npmjs.com/package/@fontsource-variable/inter) [![lucide-react 0.577.0](https://img.shields.io/badge/lucide--react-0.577.0-155995?style=for-the-badge)](https://www.npmjs.com/package/lucide-react) [![react 19.3.1](https://img.shields.io/badge/react-19.3.1-155995?style=for-the-badge)](https://www.npmjs.com/package/react) [![react-dom 19.3.1](https://img.shields.io/badge/react--dom-19.3.1-155995?style=for-the-badge)](https://www.npmjs.com/package/react-dom) [![recharts 3.11.3](https://img.shields.io/badge/recharts-3.11.3-155995?style=for-the-badge)](https://www.npmjs.com/package/recharts)

**FastAPI backend and MQTT client**

[![fastapi >=0.115](https://img.shields.io/badge/fastapi-%3E%3D0.115-336B45?style=for-the-badge)](https://pypi.org/project/fastapi/) [![uvicorn >=0.34](https://img.shields.io/badge/uvicorn-%3E%3D0.34-336B45?style=for-the-badge)](https://pypi.org/project/uvicorn/) [![websockets >=13](https://img.shields.io/badge/websockets-%3E%3D13-336B45?style=for-the-badge)](https://pypi.org/project/websockets/) [![paho-mqtt >=2.1](https://img.shields.io/badge/paho--mqtt-%3E%3D2.1-336B45?style=for-the-badge)](https://pypi.org/project/paho-mqtt/) [![pydantic >=2.10](https://img.shields.io/badge/pydantic-%3E%3D2.10-336B45?style=for-the-badge)](https://pypi.org/project/pydantic/)

</details>

<details>
<summary><strong>Dev / Build / Test Dependencies</strong></summary>

**Frontend tooling and types**

[![@types/node 26.6.11](https://img.shields.io/badge/%40types%2Fnode-26.6.11-155995?style=for-the-badge)](https://www.npmjs.com/package/@types/node) [![@types/react 19.3.3](https://img.shields.io/badge/%40types%2Freact-19.3.3-155995?style=for-the-badge)](https://www.npmjs.com/package/@types/react) [![@types/react-dom 19.3.0](https://img.shields.io/badge/%40types%2Freact--dom-19.3.0-155995?style=for-the-badge)](https://www.npmjs.com/package/@types/react-dom) [![@vitejs/devtools 0.8.3](https://img.shields.io/badge/%40vitejs%2Fdevtools-0.8.3-155995?style=for-the-badge)](https://www.npmjs.com/package/@vitejs/devtools) [![@vitejs/devtools-rolldown 0.8.3](https://img.shields.io/badge/%40vitejs%2Fdevtools--rolldown-0.8.3-155995?style=for-the-badge)](https://www.npmjs.com/package/@vitejs/devtools-rolldown) [![@vitejs/devtools-vite 0.8.3](https://img.shields.io/badge/%40vitejs%2Fdevtools--vite-0.8.3-155995?style=for-the-badge)](https://www.npmjs.com/package/@vitejs/devtools-vite) [![@vitejs/plugin-react 6.3.1](https://img.shields.io/badge/%40vitejs%2Fplugin--react-6.3.1-155995?style=for-the-badge)](https://www.npmjs.com/package/@vitejs/plugin-react) [![oxlint 1.97.0](https://img.shields.io/badge/oxlint-1.97.0-155995?style=for-the-badge)](https://www.npmjs.com/package/oxlint) [![typescript 7.0.2](https://img.shields.io/badge/typescript-7.0.2-155995?style=for-the-badge)](https://www.npmjs.com/package/typescript) [![vite 8.4.1](https://img.shields.io/badge/vite-8.4.1-155995?style=for-the-badge)](https://www.npmjs.com/package/vite)

**Backend tests**

[![pytest >=8.3](https://img.shields.io/badge/pytest-%3E%3D8.3-336B45?style=for-the-badge)](https://pypi.org/project/pytest/) [![httpx >=0.28](https://img.shields.io/badge/httpx-%3E%3D0.28-336B45?style=for-the-badge)](https://pypi.org/project/httpx/)

**Lab tools** · [Pinned downloads and checksums](scripts/install-controller.sh)

![Espressif QEMU 9.2.2 (20261109)](https://img.shields.io/badge/Espressif%20QEMU-9.2.2%20%2820261109%29-544788?style=for-the-badge) ![Xtensa GCC 8.4.0 esp-2021r2-patch5](https://img.shields.io/badge/Xtensa%20GCC-8.4.0%20esp--2021r2--patch5-544788?style=for-the-badge) [![libslirp (Arch fallback) 4.9.7-1](https://img.shields.io/badge/libslirp%20%28Arch%20fallback%29-4.9.7--1-544788?style=for-the-badge)](scripts/slirp.sh)

</details>

<details>
<summary><strong>Peer / Optional Dependencies</strong></summary>

There are no direct npm peer or optional dependencies. The separate [Wokwi sketch](firmware/sketch.ino) uses the two unpinned libraries in [libraries.txt](firmware/libraries.txt).

[![PubSubClient unpinned](https://img.shields.io/badge/PubSubClient-unpinned-146960?style=for-the-badge)](https://github.com/knolleary/pubsubclient) [![ArduinoJson unpinned](https://img.shields.io/badge/ArduinoJson-unpinned-146960?style=for-the-badge)](https://github.com/bblanchon/ArduinoJson)

The [Python MQTT simulator](firmware/simulator/requirements.txt) can reuse the backend environment.

[![paho-mqtt >=2.1](https://img.shields.io/badge/paho--mqtt-%3E%3D2.1-336B45?style=for-the-badge)](https://pypi.org/project/paho-mqtt/)

</details>

<p align="center">Made with ❤ by H0NEYP0T-466</p>
