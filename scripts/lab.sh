#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
scripts/install-controller.sh
scripts/build-controller.sh
if [[ ! -x backend/.venv/bin/uvicorn ]]; then
  python3 -m venv backend/.venv
  backend/.venv/bin/python -m pip install -r backend/requirements.txt
fi
[[ -x node_modules/.bin/vite ]] || npm ci
npm run build -- --mode lab --outDir dist-lab
echo 'Open http://127.0.0.1:8765/ — Ctrl+C stops FastAPI and QEMU.'
exec backend/.venv/bin/python -m uvicorn app.controller:app --app-dir backend --host 127.0.0.1 --port 8765 --ws-max-size 4096 --no-access-log
