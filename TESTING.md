# Verification report

This report distinguishes executable checks from source inspection and unverified requirements. All data are synthetic; simulated minutes are not measured software execution time.

## Reproduce checks

From the project root after setup:

```bash
.venv/bin/python cpp-engine/tests/test_engine.py
.venv/bin/python cpp-engine/tests/benchmark.py
.venv/bin/python -m pytest tests/backend -q
npm --prefix frontend run build
npm --prefix frontend run test:unit
```

Windows uses `.venv\Scripts\python.exe` and `npm.cmd`. CMake also registers the engine checks for CTest when Python is discovered.

For the engine suite, backend suite and production build together, run `bash scripts/verify.sh` on Ubuntu or `powershell -ExecutionPolicy Bypass -File scripts/verify.ps1` on Windows. The benchmark is a separate command so repeated correctness checks do not silently overwrite measured performance evidence.

## Current evidence

| Area | Status | Evidence / boundary |
| --- | --- | --- |
| C++ engine compilation | Passed on original Windows host | MinGW G++ 6.3, C++17 compatibility build |
| Engine known-answer and invariant tests | Passed, 17 tests reported by engine agent | Scheduling, safety, fit algorithms, disk movement, routes and native synchronization |
| Engine benchmarks | Passed on original Windows host | Seven policies at 50/100/500/1,000 jobs; actual measurements in `cpp-engine/tests/benchmark-results.json` |
| Backend integration and concurrency suite | Passed, 27 tests | Latest run: 27 passing in 9.01 seconds; includes continuous/legacy/timed simulation boundaries, authenticated WebSocket push, arrival gates, blocked-route handling, CSV import, warehouse bounds and user management |
| Initial Alembic migration | Passed | Upgrade/current verified at `001_initial` by backend agent |
| Frontend TypeScript and production build | Passed | Production assets generated; chart/workspace bundles split from the command center |
| Triage action regression tests | Passed, 18 tests | `npm --prefix frontend run test:unit`; covers validation stages, Pending dispatch navigation, active response progress, terminal history, role restrictions and escalation restart confirmation |
| Simulation clock formatting regression tests | Passed, 9 tests | Same frontend unit command; seconds/minutes/hour boundaries, fractional speeds and clocks beyond 24 hours; 27 frontend unit tests in total |
| Browser end-to-end flows | Core workflows passed | Connected-browser checks detailed in `docs/UI_VERIFICATION.md`; production and phone layout inspected |
| Standalone Playwright suite | 10 tests discovered; runner unexecuted | Source included in `frontend/tests/e2e/`; browser checks above are separate evidence |
| Ubuntu runtime / pthread branch | Unverified on original host | Windows host has no configured Linux runtime; Ubuntu build instructions supplied |
| Offline runtime | Designed for local assets | No remote tiles/CDNs/routing; a fully disconnected installation was not tested |

Measured scheduling wall times below are ranges across all seven policies, using medians of three runs per policy and four simulated workers. They include executable startup, JSON transport and computation on the original Windows 11 / Python 3.14.6 / MinGW G++ 6.3 `-O2` environment.

| Jobs | Minimum policy median | Maximum policy median | Under two seconds |
| --- | --- | --- | --- |
| 50 | 36.860 ms | 48.900 ms | Yes |
| 100 | 49.168 ms | 69.178 ms | Yes |
| 500 | 164.126 ms | 433.487 ms | Yes |
| 1,000 | 367.335 ms | 1,337.552 ms | Yes |

This meets the synopsis's 50-job algorithm target on that environment. It is not an end-to-end application latency benchmark, a concurrent-user load test, or an emergency response-time claim. Re-run on the Ubuntu presentation machine before asserting performance there.

## Important implementation limits

- The database uses constrained relational operational tables and typed JSON supporting records, rather than a fully normalized table for every entity in the master specification.
- Protected writes use a process lock plus SQLite transactions. The supplied run scripts use one backend process. Multi-worker/multi-host deployment safety is not established.
- Dispatch is an explainable feasible-team heuristic subject to human approval, not a medically validated or globally optimal response policy.
- The map is local synthetic SVG geography, not surveyed road geometry or a real emergency GIS.
- The deadlock lab operates on single-instance wait-for graphs. It does not claim general resource-allocation graph conversion or multi-instance deadlock detection.
- What-if results compare educational scheduling and aggregate demand, preserving baseline records. They do not recalculate a complete operational multi-vehicle dispatch plan.
- Warehouse capacity and audited store/release operations are implemented with bounds checking. This separate volume model does not automatically synchronize warehouse volume with dispatch consumable inventory.
- Exports cover current scenario state in CSV, JSON and PDF. Not every specialized report design requested by the master specification is independently implemented.
- Incident imports support validated JSON batches and native CSV. Complete scenario snapshot import is not implemented.
- Automated browser coverage, accessibility auditing, long-running simulation soak tests and full replay equivalence require separate evidence; source presence alone does not establish them.

These limits do not invalidate the implemented educational workflows, but they mean the repository must not be presented as satisfying every strict acceptance criterion in the master specification without qualification.

The backend's detailed coverage and model boundaries are recorded in [docs/backend/VERIFICATION.md](docs/backend/VERIFICATION.md).
