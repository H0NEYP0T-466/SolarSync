# 🛡 Security policy

## Report a vulnerability privately

Email [fezan1029@gmail.com](mailto:fezan1029@gmail.com?subject=SolarSync%20security%20report) with the subject **SolarSync security report**. Keep vulnerability details out of public issues, pull requests and MQTT topics.

Include the affected commit, operating system, mode (QEMU lab, browser demo or MQTT), steps to reproduce with simulated data, expected behavior and impact. Remove credentials, personal details, broker addresses and unrelated telemetry from any logs. Use a local test environment you control.

## Handling reports

The maintainers review reports against the latest `main` branch. We will acknowledge the report by email, try to reproduce it and discuss scope and next steps with the reporter. For confirmed issues, we will coordinate a fix and regression test before publishing details. Let us know whether you want credit. Older snapshots and downloaded HTML files have no separate patch stream.

## Deployment boundaries

| Component | Exposure and recommended use |
| --- | --- |
| ESP32-S3 lab | FastAPI listens on `127.0.0.1:8765`. The dashboard expects a same-origin WebSocket. Keep it on the lab machine. |
| Vite | The development configuration binds to all interfaces. Use `npm run dev -- --host 127.0.0.1` for local development. |
| MQTT dashboard | The optional public broker permits other users to read or send messages. Use simulated data only. Choose a private broker for isolated testing. |
| Local storage | SQLite records sensor values and controller replies. IndexedDB retains browser history. Inspect exports before sharing them. |

SolarSync models virtual loads. Its results do not establish the safety of physical mains switching.
