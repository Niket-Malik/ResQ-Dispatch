# ResQ-Dispatch

[![Build and test](https://github.com/Niket-Malik/ResQ-Dispatch/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Niket-Malik/ResQ-Dispatch/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![C++17](https://img.shields.io/badge/C%2B%2B-17-00599C)

**Explore operating systems algorithms through a simulated disaster response.** ResQ-Dispatch gives an operator a synthetic incident queue, road network, response teams, supplies, and shelter capacity. It brings scheduling, resource contention, and synchronization into a scenario where the consequences are visible.

ResQ-Dispatch is a user-space educational web application. All incidents, geography, and response estimates are synthetic. The app runs locally and has no connection to emergency services.

![ResQ-Dispatch command center with synthetic incidents, responders, road network, and selected incident details](docs/screenshots/showcase/command-center.jpg)

## What you can do

- **Triage and dispatch.** Validate an incident, review a team and route recommendation, then approve the assignment. The backend reserves supplies and releases them when the response closes.
- **Plan routes and manage capacity.** Inspect a bundled interactive map, calculate routes around blocked roads, track inventory, and allocate or release shelter places.
- **Run scenarios.** Pause, step, or run the clock continuously. Compare alternative staffing, demand, supplies, and shelter capacity while preserving the baseline.
- **Review the outcome.** Inspect analytics and audit records, and export CSV, JSON, or a printable PDF briefing.

| Dispatch and routing | Algorithm lab |
| --- | --- |
| ![Operator review of a dispatch recommendation and its route](docs/screenshots/showcase/dispatch-plan.jpg) | ![Computed Gantt timeline from the C++ scheduling lab](docs/screenshots/showcase/algorithm-lab.jpg) |

See the [application gallery](docs/SHOWCASE.md) for triage, routes, resources, shelters, analytics, and what-if comparisons.

## Operating systems lab

| Concept | What the engine demonstrates |
| --- | --- |
| CPU scheduling | FCFS, SJF, priority, round robin, SRTF, preemptive priority, and multilevel feedback queues. Incidents become jobs and teams become simulated workers. Gantt charts show the scheduling decisions. |
| Resource safety and deadlocks | Banker's algorithm checks whether a proposed allocation leaves a safe sequence. A wait-for graph illustrates cycle detection and simulated recovery. |
| Memory and disk allocation | First, best, worst, and next fit place groups into capacity bins. FCFS, SSTF, SCAN, and C-SCAN illustrate disk head movement in a separate model. |
| Synchronization | A native worker pool demonstrates bounded queues, mutual exclusion, counting semaphores, and orderly shutdown. |

The engine also calculates Dijkstra and A* routes on the synthetic road network. Operational dispatch uses separate capability, stock, and reachability checks, with human approval.

## How it runs

The frontend uses **React, TypeScript, Vite, and Recharts**. **FastAPI and SQLAlchemy** own state in **SQLite**, with **Alembic** migrations. The backend sends JSON to a **C++17** subprocess for algorithm results. A WebSocket invalidates the browser's snapshot after changes, with polling as a fallback.

~~~mermaid
flowchart LR
    UI["React command center"] -->|"HTTP operations"| API["FastAPI service"]
    API -->|"SQLAlchemy transactions"| DB[("SQLite and Alembic")]
    API -->|"JSON input"| Engine["C++17 executable"]
    Engine -->|"JSON results"| API
    Clock["Server simulation clock"] --> API
    API -->|"WebSocket state invalidation"| UI
    API --> Reports["CSV, JSON, and PDF reports"]
~~~

## Quick start

From the repository root, use Python 3.10+, Node.js 22+ with npm, and a C++17 compiler. The first setup downloads locked dependencies, migrates a local database, and builds the frontend and engine. See the [installation guide](INSTALLATION.md) for toolchain installation, interpreter discovery, and troubleshooting.

**Windows PowerShell**

~~~powershell
powershell -ExecutionPolicy Bypass -File scripts/setup.ps1
.\run.bat
~~~

The Windows production launcher serves the built app at **http://127.0.0.1:8000**. For frontend development, use the documented PowerShell launcher.

**Ubuntu**

~~~bash
bash scripts/setup.sh
bash scripts/run.sh
~~~

The development dashboard is at **http://127.0.0.1:5173** and the backend at **http://127.0.0.1:8000**. The login screen lists a built-in demo account for the local synthetic database.

## Tests and repository guide

GitHub Actions builds Windows and Ubuntu, runs the native, API, frontend, and production Chromium suites, and runs the Ubuntu native engine with ASan and UBSan. The [testing guide](TESTING.md) lists local commands and verification evidence.

| Directory | Contents |
| --- | --- |
| frontend/ | Command center, labs, and browser and frontend unit tests |
| backend/ | API, dispatch and simulation services, SQLite models, and migrations |
| cpp-engine/ | Native algorithms, engine tests, and benchmark harness |
| data/ | Synthetic scenario snapshots and import samples |
| tests/ and scripts/ | Backend verification and setup, launch, and packaging commands |
| docs/ | Workflows, screenshots, OS concepts, and verification notes |

[Architecture](ARCHITECTURE.md) · [API reference](API_DOCUMENTATION.md) · [Engine reference](cpp-engine/README.md) · [Demo walkthrough](docs/WORKFLOWS.md) · [Contributing](CONTRIBUTING.md)

## Scope and license

The simulator uses a single local backend process and public demo accounts. OS lab outputs illustrate algorithm behavior and simulated time. They are educational estimates rather than operational emergency guidance. See [Security](SECURITY.md) for reporting and supported use.

Distributed under the [MIT license](LICENSE). The bundled [nlohmann/json notice](cpp-engine/include/JSON-LICENSE.MIT) is included.
