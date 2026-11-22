#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [ ! -x .venv/bin/python ]; then
  printf 'Run bash scripts/setup.sh first.\n' >&2
  exit 1
fi
.venv/bin/python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 &
backend_pid=$!
cleanup() { kill "$backend_pid" 2>/dev/null || true; }
trap cleanup EXIT INT TERM
printf 'ResQ-Dispatch: http://127.0.0.1:5173\nAPI: http://127.0.0.1:8000/docs\n'
npm --prefix frontend run dev

