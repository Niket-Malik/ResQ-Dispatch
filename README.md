# ResQ-Dispatch

ResQ-Dispatch is a local educational disaster-relief planner with a screenshot-inspired emergency command center, a persistent FastAPI service, and a compiled C++ operating-systems laboratory. All records and geography are synthetic. It has no connection to emergency services and is not intended for unsupervised real-world dispatch.

The command center combines a selectable incident queue, a bundled interactive map, response recommendations, operator-approved dispatch, constrained resource reservation, shelter placement, simulation controls, reports, and audit records. Scheduling, safety, deadlock, allocation, disk scheduling, routing, and concurrency demonstrations call the C++ subprocess; its results are computed rather than canned chart values.

Simulation defaults to Continuous mode and runs until paused or stopped, including beyond the former one-hour limit. Optional Timed mode is available in Simulation Control. Existing saved clocks and assignments are preserved.

## Run locally

On Windows after completing setup, double-click `run.bat`. It starts the built app at `http://127.0.0.1:8000` and opens your browser after the server is ready. Keep its console open; Ctrl+C stops the server it started. If the app is already running, the launcher opens that instance. On a fresh installation, run the setup script below first.

Ubuntu prerequisites: Python 3.10+, Node.js 20+, npm, G++ with C++17 support, and optionally CMake. Install system packages first, then:

```bash
bash scripts/setup.sh
bash scripts/run.sh
```

Open [the local app](http://127.0.0.1:5173). [FastAPI's interactive API reference](http://127.0.0.1:8000/docs) is available while the backend runs. Initial setup downloads packages. The running app uses bundled code and synthetic map data, without remote tiles, routing, or hosted fonts. The interactive Swagger UI at /docs loads assets from a CDN.

On Windows, run `powershell -ExecutionPolicy Bypass -File scripts/setup.ps1`, then `powershell -ExecutionPolicy Bypass -File scripts/run.ps1` from the project directory. Setup tries the Python launcher and then Python on PATH. See [installation and troubleshooting](INSTALLATION.md) if discovery fails.

## Local demo accounts

| Username | Role | Password |
| --- | --- | --- |
| `admin` | Administrator | `ResQ-Demo-2026!` |
| `dispatcher` | Dispatcher | `ResQ-Demo-2026!` |
| `resource_manager` | Resource manager | `ResQ-Demo-2026!` |
| `analyst` | Analyst | `ResQ-Demo-2026!` |

These are deliberately documented demo credentials. Change them before any deployment outside a local demonstration. The supplied run scripts bind to the loopback interface.

## Project guide

| Area | Location |
| --- | --- |
| React / TypeScript / Vite interface | `frontend/` |
| FastAPI, persistence, dispatch and simulation | `backend/` |
| C++17 algorithms and executable tests | `cpp-engine/` |
| Installation and troubleshooting | [INSTALLATION.md](INSTALLATION.md) |
| Architecture and data flow | [ARCHITECTURE.md](ARCHITECTURE.md) |
| API usage | [API_DOCUMENTATION.md](API_DOCUMENTATION.md) |
| Verification and known limits | [TESTING.md](TESTING.md) |
| Demo workflows | [docs/WORKFLOWS.md](docs/WORKFLOWS.md) |
| OS explanation and synopsis mapping | [docs/VIVA.md](docs/VIVA.md) |

Run `python scripts/package.py` to create `resq-dispatch-source.zip`. The ZIP contains files tracked by Git in the checkout. Build outputs, local settings, dependencies, and runtime databases belong outside the tracked tree. Rebuild the engine after extraction.

After building the frontend, FastAPI also serves the production application directly at [port 8000](http://127.0.0.1:8000/). Start it from the repository root with `.venv/bin/python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000` (use `.venv\Scripts\python.exe` on Windows).

Linked sample datasets for 25, 50, 100, 500 and 1,000 incidents are bundled under `data/scenarios/`. Importable incident samples are in `data/sample-csv/`. Reproduce these without changing the running database using `python scripts/generate_sample_data.py`. Browser verification evidence and optional Playwright instructions are in [docs/UI_VERIFICATION.md](docs/UI_VERIFICATION.md).

This repository is a substantial educational implementation. The verification report distinguishes tested behavior from unverified platform branches and incomplete advanced requirements; the broad master specification should not be read as a claim that every requested feature is complete.
