# Architecture

The browser uses React and TypeScript, with Vite serving local assets and proxying backend requests. FastAPI is the authoritative service: the browser never writes the SQLite database or reserves resources independently. The C++ engine is a bounded subprocess with structured JSON input and output.

```mermaid
flowchart LR
    Operator[Human operator] --> UI[React command center]
    UI -->|HTTP session cookie| API[FastAPI /api]
    API -->|SQLAlchemy transactions| DB[(SQLite WAL)]
    API -->|JSON stdin| CPP[C++17 engine]
    CPP -->|JSON stdout| API
    SIM[Server simulation clock] --> API
    API -->|WebSocket invalidation| UI
    API --> Reports[CSV / JSON / PDF]
```

## State and safety

SQLite uses foreign keys, WAL mode and capacity/inventory constraints. Operational entities have relational tables for users, sessions, scenarios, incidents, teams, resource inventory, allocations, shelters and shelter placements. Supporting entities such as nodes, roads, audit entries, notifications, algorithm results and events use typed JSON records. This is a deliberate compact schema; it is not the fully normalized table-per-entity schema described in the master specification.

Dispatch checks the incident lifecycle, responder capabilities, responder availability, stock and road reachability before reserving a team and supplies. A process lock serializes protected local paths. SQLite `BEGIN IMMEDIATE` reserves the writer before evaluating stock/team availability, and the transaction commits related updates together. The supported local launch uses a single backend worker because one authoritative simulation loop is required. Cross-process database commit serialization does not make multiple independent simulation loops safe.

The normal lifecycle is NEW → VALIDATING → TRIAGED → PENDING → ASSIGNED → EN_ROUTE → ON_SITE → COMPLETED. Assignment occurs through the dispatch endpoint, not by setting ASSIGNED manually. Exceptional states are checked by the backend. Resource release accompanies terminal response handling. Shelter placement checks capacity and requested suitability before changing occupancy.

## Authentication and permissions

Passwords use PBKDF2-HMAC-SHA256 with individual random salts. Login creates an opaque server-side session and an HttpOnly, same-site cookie. Each protected mutation checks the authenticated user's role on the server; the administrator can perform all role-scoped operations. The local HTTP cookie and documented demo credentials are suitable for the local demo setup only.

## Engine boundary

`backend/app/engine.py` starts `cpp-engine/build/resq-engine` (`.exe` on Windows), sends one JSON request, checks the return code and parses JSON output. `RESQ_ENGINE` can select another binary. Each call is bounded by a subprocess timeout. No algorithm result is fabricated when the binary is missing.

Scheduling treats incidents as educational jobs, not medically validated dispatch rules. Banker's safety demonstration uses declared maximum claims. Memory-fit algorithms model bins. Disk scheduling measures movement on a one-dimensional cylinder model. Road routing is a separate weighted-graph algorithm. The native concurrency demonstration exercises real synchronization primitives; it is distinct from FastAPI's transactional operational dispatch.

## Realtime and persistence

The backend owns the simulation clock and lifecycle progression. Browser simulation buttons send commands; they do not advance authoritative records locally. WebSocket messages invalidate the client's state query, which then retrieves a consistent snapshot. The client falls back to polling when the socket is disconnected. Records and simulation state are persisted; restarting the service does not mean deleting and reseeding an existing database.

## Map and reports

The map is a bundled SVG synthetic geography with network nodes, incidents, responders, shelters, selected routes and road restrictions. It uses no paid tiles, external map SDK or routing API. Geographic labels provide context, but coordinates and travel estimates are educational rather than surveyed Toronto road geometry.

CSV, JSON and PDF exports derive from the current backend state. The pypdf briefing contains text with standard PDF fonts and uses no raster image processing. JSON preserves the complete Unicode source data. Report assumptions and synthetic labels distinguish simulated estimates from measured software timings. Engine benchmark output measures wall-clock execution separately from simulated response/service durations.

## Release behavior

Read-only snapshots use SQLite read transactions. Lab calculations capture the scenario before running the C++ subprocess and open a short write transaction to save the result. The dashboard reads the latest 250 events and audit records by timestamp. Every 100 simulation ticks, the backend trims that scenario's events to 1,000 recent records. Audit and shelter assignment history are preserved.

An approved escalated assignment continues through travel, on-site service, and completion. Restarting validation still requires confirmation before releasing an active assignment. A blocked route returns an affected traveling assignment for replanning and releases its reservations.
