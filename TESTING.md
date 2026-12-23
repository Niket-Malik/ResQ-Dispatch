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

## Release checks

The GitHub Actions workflow builds and tests Ubuntu and Windows, runs the production browser suite, and configures ASan and UBSan for the Ubuntu native engine. See [GitHub Actions](https://github.com/Niket-Malik/ResQ-Dispatch/actions/workflows/ci.yml) for current hosted results.

From the project root in Windows PowerShell, after setup, run the production browser suite with a new database filename:

~~~powershell
$env:RESQ_DATABASE_URL = 'sqlite:///./backend/browser-test.db'
$env:RESQ_BROWSER_BASE_URL = 'http://127.0.0.1:8000'
$env:RESQ_BROWSER_SERVER = '".venv/Scripts/python.exe" -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000'
npm.cmd --prefix frontend exec -- playwright install chromium
npm.cmd --prefix frontend run test:e2e
~~~

On Ubuntu, set the same variables with export, substitute .venv/bin/python in RESQ_BROWSER_SERVER, and use npm. Stop other processes you own on port 8000 first. The suite leaves its SQLite file in place. Reuse the file to check saved-state behavior or choose a new filename for a clean run.

The backend retention test advances 1,100 ticks and verifies the stored event limit and dashboard slice. The migration regression upgrades a populated revision-001 database and checks historical rows, new assignments, and uniqueness and capacity constraints.

### Windows release recheck

| Check | Observed result |
| --- | --- |
| Clean Windows onboarding | Python 3.14.6 was discovered using the Windows launcher. The documented setup installed locked packages, upgraded SQLite, and built the engine and frontend. Both Windows launchers served the UI and returned a healthy engine status. |
| Native C++ | 18 engine cases passed. MinGW GCC 6.3 direct and CMake/Ninja builds passed strict warnings, and CTest passed. |
| Backend and frontend | 40 backend cases and 27 frontend unit cases passed. The production build and unused TypeScript declaration check passed. |
| Production browser | 11 Chromium cases passed on a fresh database and 11 passed on a previously exercised database. |
| Performance | All 28 scheduling benchmark combinations completed. Median wall time across seven policies ranged from 28 to 31 ms at 50 jobs and 217 to 467 ms at 1,000 jobs. |
| Simulation soak | An 80-second run with 1,000 incidents at 10x remained running and advanced to 770 simulated seconds. All 12 snapshots completed. The slowest took 3.52 seconds with Python allocation tracing enabled. |
| Dependency checks | The npm audit had zero advisories and pip check passed. The Python audit retained one Pillow advisory. See [Security](SECURITY.md). |
| Platform limits | No Linux guest or MinGW sanitizer runtime was available on the audit host. Hosted runner results are recorded separately in GitHub Actions. Full offline operation and long-run leak behavior remain unverified. |

### Publication follow-up

The initial hosted run exposed a race in sign-in. A fresh browser could request its signed-in state before SQLite committed the new session, and a pending anonymous state request could interfere with the refresh. The follow-up verifies commit-before-headers at the ASGI boundary and exercises the delayed anonymous response in Chromium. The updated local run passed 41 backend cases and 12 production browser cases with a fresh database.

### Showcase verification

The clean Windows installation was checked with Python 3.14.6, Node.js 24, and MinGW GCC 6.3. The engine passed 20 cases including checked integer input and an iterative walk of a 1,500-edge dependency chain. The API passed 41 cases including the populated SQLite migration and strict PDF parsing of all incident IDs across multiple pages. The frontend passed 27 unit cases. Production Chromium covers 14 workflows, including keyboard map selection, mobile shelter tables and timelines, analytics, and the What-if calculation.

The Windows verification used scripts/setup.ps1 and scripts/verify.ps1 from an isolated source copy. The direct C++ build also used -Wall -Wextra -Wpedantic -Werror. The browser runs used a disposable SQLite database with the production server environment above, then reused it for a second run. The benchmark command in Reproduce checks completed all 28 cases. Across seven policies the 1,000-job median wall times ranged from 322 to 839 ms.

A Windows load check used a generated 1,000-incident, 65-team scenario at 10× playback. For 175 seconds, batches of four parallel state snapshots and two parallel shelter placement and release pairs ran every six seconds. The clock advanced 1,750 simulated seconds, and all 120 snapshots and 120 writes succeeded. Read latency was 1.23 seconds at the 95th percentile, with a 1.40-second maximum. Process working set was 109 MiB after warm-up, 134 MiB at the sampled peak, and 127 MiB at the last sample. The final SQLite database and WAL were 1.25 and 4.09 MiB. All load-test shelter placements were released. The independent retention regression exercises the pruning threshold. These results describe a limited local workload. They leave multi-hour stability and production deployment unverified.

Fresh-environment pip-audit and npm audit reported zero known advisories. The Pillow finding in the historical table refers to the previous ReportLab-based PDF export.

## Historical verification evidence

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
| Offline runtime | Designed for local assets | No remote map tiles or routing; Swagger UI uses a CDN, and a fully disconnected installation was not tested |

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
