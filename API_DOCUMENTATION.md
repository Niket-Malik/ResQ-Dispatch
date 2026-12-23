# API documentation

The backend exposes a generated OpenAPI document at `/openapi.json` and interactive documentation at [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs). This file describes the principal workflows; [backend/API_CONTRACT.md](backend/API_CONTRACT.md) has request shapes used by the interface.

All paths below are prefixed with `/api`. Except for health and login, requests require the session cookie created by login. Mutating requests must pass server-side role checks. Error responses use `{ "detail": ... }` with HTTP 401 for missing authentication, 403 for role denial, 409 for operational conflicts and 422 for invalid input.

| Area | Method and path | Purpose |
| --- | --- | --- |
| Health | `GET /health` | Process and engine availability |
| Authentication | `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` | Local session management |
| Snapshot | `GET /state` | Active scenario, incidents, teams, inventory, shelters, roads, metrics, events and current user |
| Incidents | `GET /incidents`, `POST /incidents`, `PATCH /incidents/{id}`, `DELETE /incidents/{id}` | Incident records; deletion is constrained |
| Lifecycle | `POST /incidents/{id}/transition` | Validated status change |
| Planning | `POST /incidents/{id}/recommend` | Compatible resources, reachable teams and explanation |
| Dispatch | `POST /incidents/{id}/dispatch`, `POST /incidents/{id}/reassign` | Atomic reservation or reassignment |
| Rejection | `POST /recommendations/{id}/reject` | Audited operator rejection |
| Scenarios | `GET /scenarios`, `POST /scenarios/generate`, `POST /scenarios/{id}/activate` | Create or switch preserved scenarios |
| Simulation | `POST /simulation/control` | Start, pause, resume, stop, reset, step, speed, or timed-run configuration |
| Inventory | `POST /resources`, `PATCH /resources/{id}` | Add or update stock with constraints |
| Warehouses | `PATCH /warehouses/{id}`, `POST /warehouses/{id}/storage` | Update capacity or store/release bounded independent volume |
| Teams | `POST /teams`, `PATCH /teams/{id}` | Add or update response teams |
| Shelters | `PATCH /shelters/{id}`, `POST /shelters/{id}/allocate` | Capacity/status changes and constrained group placement |
| Release shelter | `DELETE /shelter-assignments/{id}` | Release capacity, retain history, and allow the group to reserve again |
| Roads | `PATCH /roads/{id}` | Block or reopen synthetic road edges |
| Routing | `POST /routes` | Dijkstra or A* route on the current network |
| C++ laboratory | `POST /algorithms/run` | Execute engine JSON operation |
| Analytics | `GET /analytics` | Metrics derived from current records |
| What-if | `GET /what-if`, `POST /what-if` | Saved independent educational comparisons |
| Notifications | `PATCH /notifications/{id}` | Mark read or dismiss |
| Audit | `GET /audit` | Persisted decisions and mutations |
| Settings | `PATCH /settings` | Administrator priority-weight configuration |
| Users | `GET /users`, `POST /users`, `PATCH /users/{id}`, `DELETE /users/{id}` | Administrator account management and password reset; self-deletion/demotion is prevented |
| Password | `POST /auth/password` | Change the current account's password using `current_password` and `new_password` (at least 12 characters), then sign in again |
| Import | `POST /import`, `POST /import/csv` | Validate a JSON batch or raw UTF-8 CSV and insert atomically. CSV supports quoted newlines and a 5 MB limit |
| Exports | `GET /reports/json`, `/reports/csv`, `/reports/pdf` | Download current scenario output |

## Dispatch example

Use a cookie jar in a local terminal:

```bash
curl -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"username":"dispatcher","password":"ResQ-Demo-2026!"}' \
  http://127.0.0.1:8000/api/auth/login

curl -b cookies.txt http://127.0.0.1:8000/api/state
```

Create a synthetic incident with a real node ID from the state snapshot:

```json
{
  "type": "Medical assistance",
  "description": "Synthetic medical call for a supervised exercise.",
  "location": "Bay Street training location",
  "node_id": "N22",
  "severity": "HIGH",
  "affected": 1,
  "service_duration": 12,
  "capabilities": ["medical"],
  "required_resources": {"medical_supplies": 2}
}
```

Use the returned incident ID to transition through VALIDATING, TRIAGED and PENDING. Request a recommendation, inspect `feasible`, `explanation`, `rejected` and `route`, then explicitly approve using `team_id` and the returned recommendation ID. A recommendation alone does not reserve stock or dispatch a team. A duplicate or stale commit is rejected if current constraints no longer hold.

## Engine example

```json
{
  "operation": "schedule",
  "algorithm": "RR",
  "workers": 2,
  "quantum": 2,
  "aging": 10,
  "context_switch": 0,
  "jobs": [
    {"id": "A", "arrival": 0, "burst": 8, "priority": 3},
    {"id": "B", "arrival": 1, "burst": 4, "priority": 1}
  ]
}
```

The result contains actual Gantt segments, per-job timing and aggregate metrics. See [cpp-engine/README.md](cpp-engine/README.md) for operation-specific payloads and model definitions.

## Realtime

Connect to `/ws` using the authenticated session cookie. `{ "type": "state_changed", ... }` messages signal that the browser should refetch `/api/state`. The socket is an invalidation channel, not an independent source of editable operational state.
