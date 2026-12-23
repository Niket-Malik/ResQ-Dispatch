# Browser verification

Verified through the browser against the running local development application and then its production build on 22 November 2026. The production app is served by FastAPI at `http://127.0.0.1:8000/`; Vite development uses port 5173. These checks used synthetic records only.

| Workflow | Observed result |
| --- | --- |
| Local authentication | Demo administrator signs in; authenticated state loads |
| Command center | Incident queue, map, details, live connection and persisted metrics render |
| Search/filter/selection | Critical filter narrows the queue; selection changes the incident detail and highlighted marker |
| Incident creation | New medical incident appears with entered description and a persisted identifier |
| Validation and triage | NEW advances to VALIDATING, TRIAGED and PENDING through operator controls |
| Dispatch lifecycle | Feasible recommendation approves; ASSIGNED progresses through EN_ROUTE and ON_SITE to COMPLETED; team availability returns |
| Shelter placement | Four-person group increases occupancy from 0 to 4 and reduces available places from 960 to 956 |
| Graph route | Computed route displays 9.98 km and 22.0 simulated minutes on the tested starter graph |
| Scheduling | Real C++ result produces per-worker Gantt segments and computed waiting/turnaround/response/utilization metrics |
| Banker safety | Submitted matrices produce a safe sequence P1, P3, P4, P0, P2 and computed need matrix |
| Deadlock | Submitted T1→T2→T3→T1 graph detects its cycle and reports a simulated dependency release |
| Fit allocation | Best Fit computes 1,167 placed units with per-bin free capacities |
| Disk scheduling | SCAN computes 331 cylinders of head movement for the submitted reference input |
| Synchronization | 100 actual threaded jobs complete exactly once, with 0 violations and resources released |
| Simulation | Start advances the server clock; Pause freezes it; stopped/paused clock is displayed |
| Reports | CSV download succeeds and is saved by the browser as `resq-operations.csv` |
| Navigation | All twelve application workspaces render their intended headings and populated data or functional forms |
| Administration | Local users load from the protected GET endpoint and display their actual roles |
| Persistence | Browser reload and backend restarts preserve created incident, completed assignment and shelter placement |
| Marker clustering | Selecting a two-incident cluster opens the actual incident list |
| Responsive layout | Phone viewport stacks map, queue and details; measured document width equals viewport width, without horizontal overflow |
| Independent what-if | Baseline and modified C++ schedules return saved comparison metrics without changing operational assignments |
| Production assets | Built application loads and maintains an authenticated WebSocket connection from port 8000 |

Screenshots in `docs/screenshots/` record desktop and phone layouts. UI operations are asynchronous; assertions must wait for their resulting state, not only the click to finish.

## Original end-to-end suite

On 23 November 2026 the triage action was verified again in the production build. A new synthetic incident progressed through validation and into Pending; Continue to dispatch opened the planning controls. An approved incident at On Site displayed an enabled View response progress action instead of an unexplained disabled validation button. The panel now states the current status and next action. A running simulation may automatically advance NEW to VALIDATING; pause it for a manual three-click demonstration. Sixteen isolated frontend regression tests cover these state/role combinations.

Ten Playwright tests are included in `frontend/tests/e2e/operations.spec.ts`. Discovery was checked with `npm --prefix frontend run test:e2e -- --list`. The separate Playwright runner was **not executed** in this environment; the browser checks above were performed using the connected browser automation tools.

To run the suite yourself, start the app with the supplied run script, then in another terminal:

```bash
cd frontend
npx playwright install chromium
npm run test:e2e
```

Use the starter flood scenario and documented demo credentials. The suite adds synthetic incidents and shelter groups and advances the scenario clock. Use a separate local database for repeatable test runs by setting `RESQ_DATABASE_URL` before launching the backend.

The checks are not a complete accessibility audit, exhaustive test of every role/control combination, performance load test, or long-running simulation soak test. Full event-replay equivalence, general multi-instance deadlock detection, every specialized report format, and all advanced requirements in the master specification are not verified or claimed.

Escalation restart was subsequently verified on 23 November 2026: an assigned synthetic incident was escalated, Restart validation opened the release confirmation, Keep current response left it escalated, and confirmation returned it to VALIDATING. Advance validation then progressed through TRIAGED to PENDING. The original user incidents were left unchanged. The current regression suites have 18 frontend unit tests and 22 backend tests; the standalone Playwright suite remains unexecuted.

Continuous timer fix verified on 23 November 2026 using an isolated database/browser preview: starting at 59:59 advanced to 01:00:00 and remained Running. The clock continued past 01:01 while the old 3600-second duration remained configured and auto-stop was disabled. Timed/Continuous mode changes preserved elapsed time, and Pause/Resume continued working beyond the boundary. The preview was shut down after verification; production incident records were not reset. Screenshot: `docs/screenshots/continuous-timer-fix.jpg`. Latest verification: 27 backend tests, 27 frontend unit tests and production build passed.

For release verification, run the current Playwright suite against a production bundle and a disposable SQLite database. The suite modifies synthetic records. It verifies that a selected historical incident retains a map marker and that selecting another incident clears the previous route. The existing images remain historical screenshots.

The release recheck passed all 11 production Chromium cases on both a new database and a previously exercised database. The historical record above describes the original verification. It does not establish fresh mobile or accessibility testing for this release.

The browser suite also tests signing in while the first anonymous session check is still pending. The signed-in dashboard must load without waiting for the stale anonymous response.

## Showcase browser checks

The [gallery](SHOWCASE.md) contains nine captures from the running production application at 1440 × 900. Chromium checks include 390 × 844 layouts, keyboard activation of incident markers, focus on scrollable results, and charts with computed data. Automated axe checks sample the command center, shelters, algorithm lab, and analytics at desktop and mobile sizes. This is targeted coverage and leaves full manual assistive-technology testing open.
