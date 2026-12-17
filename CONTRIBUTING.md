# 🤝 Contributing to SolarSync

Start with the [README](README.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). For a possible vulnerability, use the [private reporting process](SECURITY.md).

## Report a problem or propose a change

- [Report a bug](https://github.com/H0NEYP0T-466/SolarSync/issues/new?template=bug_report.yml) with the mode, starting time, weather, battery charge, requested loads and exact steps. Include the expected and observed source or relay mask. Remove private data from screenshots and logs.
- [Propose a feature](https://github.com/H0NEYP0T-466/SolarSync/issues/new?template=feature_request.yml) with a use case, alternatives and a way to verify the change. Discuss changes to the serial protocol or energy accounting before implementing them.

## Set up a branch

Fork SolarSync on GitHub, then replace YOUR-USERNAME with your account name.

```bash
git clone https://github.com/YOUR-USERNAME/SolarSync.git
cd SolarSync
git remote add upstream https://github.com/H0NEYP0T-466/SolarSync.git
git switch -c fix/relay-priority
npm ci
```

Follow the [lab setup](docs/esp32-lab.md) for the controller or the [MQTT guide](docs/mqtt-dashboard.md) for the separate two-relay dashboard. The lab setup creates the backend virtual environment. Stop the running lab with Ctrl+C before rebuilding its firmware.

## Keep changes focused

- **React and TypeScript** — use two spaces and the existing single-quote style. Keep energy calculations in `src/model.ts` and controller communication in `src/useSimulation.ts`. Follow the React hooks and TypeScript rules in [.oxlintrc.json](.oxlintrc.json).
- **Python** — use four spaces, type hints and explicit validation at the API boundary. Keep tests independent of personal telemetry databases.
- **C++** — use two spaces and preserve the freestanding Xtensa build. Document changes to units, bit order or frame fields at both ends of UART0. Update the matching integration tests.
- **Documentation** — update relevant instructions, screenshots and dependency badges when behavior or packages change. Keep the browser demo, QEMU lab and MQTT dashboard clearly distinguished.

## Verify your work

Run commands from the repository root. Record any checks you could not run and why.

| Command | What to check |
| --- | --- |
| `npm run lint` | Oxlint rules |
| `npm run build` | TypeScript and Vite production build |
| `npm test` | Browser model, schedules and energy accounting |
| `npm run test:lab` | After lab setup, rebuild the firmware and run pytest and Node tests. Check that emulator tests actually ran. |
| `npm run presentation` | Refresh the standalone HTML if the browser demo changed. Open it locally to verify. |

For controller changes, reset the lab and pause at 10 AM. Turn on the AC. Confirm Hybrid with a 228 W battery contribution. Switch to Cloudy and check WAPDA, then disconnect the grid and confirm that the AC suspends. Add a regression test under `tests/` or `backend/tests/` for changed behavior.

## Submit a pull request

Review `git diff`, stage only relevant files and run `git diff --cached --check`. Keep local tools, secrets, databases and build directories out of the commit. Commit your changes, run `git push -u origin HEAD` and open a pull request against `H0NEYP0T-466/SolarSync:main`. Link the issue, explain what changed, list the checks you ran and include screenshots for interface changes.
