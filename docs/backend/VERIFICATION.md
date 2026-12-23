# Backend verification

The FastAPI API is executable local software backed by persistent SQLite and the actual compiled C++ engine. It is an educational synthetic-data system. It does not contact emergency services.

Verified on Windows with Python 3.14.6 using the project's virtual environment:

```
.venv\Scripts\python.exe -m pytest tests/backend -q
```

Result: **27 tests passed**. The tests cover authentication and RBAC; 50-record deterministic seed; full validation/triage/dispatch/completion/release workflow; rejection of dispatch before the simulation arrival time; confirmed escalation revalidation with atomic team/stock release and subsequent redispatch; duplicate detection; invalid transitions; two simultaneous dispatchers competing for one team; inventory shortage rollback; shelter capacity and facilities; actual C++ graph routing and road blockage replanning; halting active assignments when their route is blocked; rejecting dispatch before the simulation-clock arrival; C++ scheduler integration; independent what-if comparison; PDF/CSV/JSON downloads; atomic import validation; native CSV import; warehouse storage/capacity validation; user creation/update/password reset/deletion; authenticated WebSocket state push; simulation clock controls; continuous execution beyond one hour, legacy completed-run resumption, explicit timed-end clamping, run-mode validation and mode-preserving reset; persistence through separate database connection; reproducible scenario regeneration; preserved scenario switching; notifications/audit; untrusted browser-origin rejection.

The suite found and fixed a blocking lock in the async simulation loop and a whole-tick conversion mismatch at the C++ boundary.

A real Uvicorn server was also launched with a temporary database using `python tests/backend/check_live_websocket.py`. HTTP login, authenticated WebSocket protocol upgrade, initial state and mutation invalidation all passed. `websockets` is an explicit runtime dependency. Idle connections receive invalidations only after successful mutations; running simulation ticks trigger updates. Playback at 1× advances one simulated second per wall second. A manual step advances five simulated seconds multiplied by the selected speed.

`python tests/backend/benchmark.py` measured generation, full-state retrieval and an actual C++ PRIORITY schedule through HTTP at 50, 100, 500 and 1,000 incidents. Results and machine details are in `docs/backend/BENCHMARKS.json`. The 50-job schedule API call measured 0.1622 seconds (43.205 milliseconds inside C++); the target of processing 50 incidents within two seconds was met for this measured algorithm run. This does not assert every operational workflow or every policy meets that target. The 1,000-job schedule API call measured 2.5874 seconds. These are individual measurements rather than a statistical load test.

## Consistency and integration

SQLite foreign keys, inventory/capacity check constraints, unique team-to-incident assignment and write transactions protect committed state. A write transaction uses `BEGIN IMMEDIATE` before evaluating stock/team availability, serializing concurrent requests. Blocking database work runs outside the async event loop. All related dispatch updates commit or roll back together. Resource requests are checked again at approval; recommendations reserve nothing. C++ subprocesses have a 20-second timeout. The server-controlled simulation stores its clock/status; scenario reset creates a new reproducible copy and preserves the previous run.

Authentication uses PBKDF2-HMAC-SHA256 with unique 128-bit salts and 350,000 iterations. Session tokens have 256 bits of entropy, only SHA-256 token digests are stored, and cookies are HttpOnly and same-site strict with eight-hour expiry. HTTPS automatically enables the cookie Secure flag. Demo credentials must be changed outside a local demonstration.

## Limits and deliberately explicit scope

- Ubuntu installation and pthread runtime are not executed in this Windows environment.
- API tests are not browser E2E tests. Authenticated WebSocket push is integration-tested with TestClient and a real Uvicorn process; browser-observed animation must be verified separately.
- Main relational entities are users, sessions, scenarios, incidents, teams, resources, allocations, shelters and shelter assignments. Supporting roads, nodes, notifications, events, audit, warehouse, recommendation, reports and algorithm results use typed JSON records rather than separate normalized tables for every requested noun.
- Dispatch recommends the nearest available compatible team subject to inventory and road feasibility. It does not solve global multi-vehicle optimization. Its priorities are configurable academic scores, not medically validated triage.
- What-if uses independent C++ schedules, stock/demand and shelter-capacity estimates. It does not clone and rerun all geographical dispatch assignments. Schedule arrival/service values round up to whole simulated minutes.
- Routes use local synthetic grid road data and travel-time weights. No real road or weather data is used. A changed road invalidates pending recommendations. Blocking an approved travel route stops its incident at BLOCKED, returns its resources and requests operator replanning rather than silently committing a new route.
- The simulation explicitly advances validated assignments and arrivals. It never automatically approves dispatch. Arrivals enter VALIDATING and require operator triage. Clock reset copies the seeded baseline into a new saved scenario.
- Reports provide an operational incident summary and database snapshot. Separate specialist PDF report templates for each requested report type are not provided.
- Imports accept validated JSON incident batches and native CSV. Complete scenario snapshot import is not provided.
- Warehouse supports capacity changes and audited storage/release with bounds checking. It is a separate educational storage model; it does not automatically synchronize physical warehouse volume with dispatch supply stock.
- Admin supports user creation, role/name changes, password reset and deletion. Operators can change their own password. Self-deletion and self-removal of administrator role are prevented.
- Use one Uvicorn worker for one authoritative simulation loop. SQLite transactions protect commits across processes, but multi-process simulation clocks are not supported.

The checks above describe the original verification. Release regression coverage includes schema migration of populated databases, escalation completion, repeat shelter allocation, sample imports, worker-count limits, session revocation, and event retention. See [TESTING.md](../../TESTING.md).
