# Installation

## Ubuntu

Use Python 3.10 or newer, Node.js 22 or newer, npm, and G++ supporting C++17. Ubuntu's default Node.js package may be older; use a supported Node release before setup.

```bash
sudo apt update
sudo apt install python3 python3-venv python3-pip build-essential cmake
node --version
npm --version
bash scripts/setup.sh
bash scripts/run.sh
```

Setup creates `.venv`, updates pip to at least 26.2, installs the hash-locked Python dependencies and frontend lockfile dependencies, compiles the engine, and builds the frontend. The application starts at `http://127.0.0.1:5173`; Vite proxies `/api` and `/ws` to `127.0.0.1:8000`. Keep the terminal open. Ctrl+C stops the frontend and the backend started by the run script.

The C++ engine can also be built independently:

```bash
cmake -S cpp-engine -B cpp-engine/build -DCMAKE_BUILD_TYPE=Release
cmake --build cpp-engine/build -j2
.venv/bin/python cpp-engine/tests/test_engine.py
```

Without CMake, create `cpp-engine/build` and run:

```bash
g++ -std=c++17 -O2 -pthread -I cpp-engine/include cpp-engine/src/main.cpp -o cpp-engine/build/resq-engine
```

## Windows

Install Python, Node.js, and a C++17-capable MinGW or CMake toolchain. From PowerShell in the project directory:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/setup.ps1
powershell -ExecutionPolicy Bypass -File scripts/run.ps1
```

If setup cannot discover Python, pass -PythonPath with the full path to python.exe. The Windows fallback compiler uses the engine's native Windows synchronization branch. Ubuntu uses pthreads and POSIX semaphores. Those are distinct platform paths; passing Windows tests does not establish that the Ubuntu path was executed.

For a clean dependency audit, install from a fresh clone or create a separate environment. Re-running setup installs the current lock but can leave unused dependencies from earlier builds in an existing environment.

## Separate development terminals

```bash
# Terminal 1, project root
.venv/bin/python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
# Terminal 2, project root
npm --prefix frontend run dev
```

Windows uses `.venv\Scripts\python.exe` and `npm.cmd` for the equivalent commands. The frontend production bundle is created with `npm --prefix frontend run build`.

## Offline runtime and state

Internet access is needed for initial system and package installation. No external maps, map tiles, routing, imagery, or hosted fonts are required by the interface. The interactive Swagger UI loads CSS and JavaScript from a CDN. Preserve the installed environment and `node_modules` if the next run must be offline. The source ZIP intentionally excludes those dependencies.

SQLite data remains on disk across backend restarts. Seed data is created on first initialization. Scenario generation selects a new scenario while preserving prior scenarios. Changing the active scenario does not require deleting the database. Back up the SQLite file while the service is stopped before experiments that change stored data.

Alembic migrations run before local startup and during setup. Revision 002_shelter_history backfills scenario IDs for existing shelter assignments and preserves released rows and the positive group-size constraint. A group can have one active assignment per scenario. From the project root, `.venv/bin/python -m alembic -c backend/alembic.ini upgrade head` applies the initial schema; `.venv/bin/python -m alembic -c backend/alembic.ini current` shows the revision. Windows uses `.venv\Scripts\python.exe`. The initial migration supports earlier startup-created databases. To test an existing installation, stop the service and migrate a separate copy of its database.

## Troubleshooting

| Symptom | Action |
| --- | --- |
| Login screen cannot connect | Confirm the backend runs on port 8000 and launch Vite through the supplied config. |
| Port already in use | Stop the existing process you own, or change both server and Vite proxy ports together. |
| C++ engine unavailable | Compile it into `cpp-engine/build/resq-engine` (`.exe` on Windows), or set `RESQ_ENGINE` to the executable's absolute path before starting the backend. |
| Missing C++ JSON header | Keep the bundled `cpp-engine/include/json.hpp`; it removes a runtime download dependency. |
| Python or npm command missing | Install the tool and open a fresh terminal so PATH updates apply. |
| PowerShell rejects npm.ps1 | Use `npm.cmd`, as the Windows scripts do. |
| API rejects an action | Read the visible error: permissions, incident transition order, resource shortages and capacity conflicts are enforced by the backend. |
| Map route disappears after road edit | Recompute the route; old routes are deliberately invalidated when restrictions change. |
| WebSocket disconnected | The client retries and polls state as a fallback. Confirm `/ws` is proxied to the backend. |

The supplied configuration is for local demonstration, not an internet-facing hardened deployment. Demo credentials, transport, trusted origins, backup policy and operational security require a separate deployment review.
