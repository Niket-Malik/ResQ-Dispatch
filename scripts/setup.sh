#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
command -v python3 >/dev/null
command -v node >/dev/null
command -v npm >/dev/null
command -v g++ >/dev/null
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m alembic -c backend/alembic.ini upgrade head
if [ -f frontend/package-lock.json ]; then
  npm --prefix frontend ci
else
  npm --prefix frontend install
fi
mkdir -p cpp-engine/build
if command -v cmake >/dev/null; then
  cmake -S cpp-engine -B cpp-engine/build -DCMAKE_BUILD_TYPE=Release
  cmake --build cpp-engine/build -j2
else
  g++ -std=c++17 -O2 -pthread -I cpp-engine/include cpp-engine/src/main.cpp -o cpp-engine/build/resq-engine
fi
npm --prefix frontend run build
printf '\nSetup complete. Run: bash scripts/run.sh\n'

