# Local API contract

All operations use `/api`; login sets an HttpOnly same-site session cookie. Demo users: `admin`, `dispatcher`, `resource_manager`, `analyst`, each password `ResQ-Demo-2026!`. The application never contacts emergency services. All records are synthetic.

`POST /auth/login {username,password}` → `{user:{id,username,role}}`; `POST /auth/logout`; `GET /auth/me`.

`GET /state` → `{user,scenario,incidents,teams,resources,shelters,warehouses,nodes,roads,notifications,audit,simulation,metrics,settings,engine_available}`.

Incident: `{id,scenario_id,type,title,description,node_id,x,y,location,severity,affected,arrival_time,service_duration,required_resources:{medical_supplies:1},capabilities:['medical'],status,assigned_team,assigned_operator,priority_score,created_at,updated_at,synthetic:true,notes:[],history:[]}`. Severity: `CRITICAL|HIGH|MEDIUM|LOW`; mode: `normal|disaster|event`. Team: `{id,name,capabilities,available,x,y,node_id,assigned_incident}`. Resource: `{id,name,category,total,available}`. Shelter: `{id,name,x,y,node_id,capacity,occupancy,accessible,facilities,status}`. Road `{id,source,target,distance,travel_time,blocked,accessible}`. Node `{id,x,y,name}`. Simulation `{status,clock,speed,tick,seed}`. Dates ISO UTC.

`POST /incidents` accepts type,title,description,node_id,severity,affected,service_duration,required_resources,capabilities,mode,location. Defaults sensible. `PATCH /incidents/{id}` updates description/title/severity/affected/location/notes; `DELETE` only unassigned incident.

`POST /incidents/{id}/transition {status,note?}` enforces NEW→VALIDATING→TRIAGED→PENDING→ASSIGNED→EN_ROUTE→ON_SITE→COMPLETED. Dispatch itself creates ASSIGNED. CANCELLED/BLOCKED/ESCALATED supported subject to rules. `POST /incidents/{id}/recommend {}` returns `{id,incident_id,team_id,route,alternatives,feasible,explanation,rejected,resource_feasible,score,shelter,estimated_minutes}`. `POST /incidents/{id}/dispatch {team_id,recommendation_id?}` commits atomically for PENDING/TRIAGED/ESCALATED. `POST /recommendations/{id}/reject {reason}`. `POST /incidents/{id}/reassign {team_id}`.

`POST /scenarios/generate {template:'flood',count:50,seed:42,teams:12,road_blockage:0.1,shelter_capacity:240,supply_stock:500}` creates new scenario and selects it, preserving previous records. template normal/flood/earthquake/cyclone/fire/event/shortage/roadblock/deadlock/custom. `GET /scenarios`; `POST /scenarios/{id}/activate`.

`POST /simulation/control {action:'start'|'pause'|'resume'|'stop'|'reset'|'step',speed?:1}`. Speeds .5,1,2,5,10. `WS /ws` pushes state invalidation `{type:'state_changed',clock}` once per second; clients refetch /state. Auth cookie required.

`POST /resources {name,category,total}`; `PATCH /resources/{id} {total?,available?,name?}`; `POST /teams`; `PATCH /teams/{id} {available?,name?}`. `POST /shelters/{id}/allocate {group_id,people,accessible?,facilities?:[]}`; `DELETE /shelter-assignments/{id}`. `PATCH /shelters/{id} {capacity,status}`. `PATCH /roads/{id} {blocked}`; `POST /routes {start,goal,algorithm:'dijkstra'}`.

`POST /algorithms/run` engine JSON pass-through. `GET /analytics`; `POST /what-if {extra_teams,incident_multiplier,supply_multiplier,shelter_capacity_delta,algorithm}` independent saved comparison, no baseline mutation. `GET /what-if`. `GET /audit`; `PATCH /notifications/{id} {read?,dismissed?}`; `PATCH /settings {severity_weight,waiting_weight,population_weight,travel_weight}` admin only; `GET /users`; `POST /users {username,password,role}` admin only.

`GET /reports/json|csv|pdf` attachment derived from database. `POST /import {incidents:[...]}` validates full batch then inserts atomically; duplicates/errors return 422. All errors JSON `{detail:string|array}` with proper status. Unauthorized 401, forbidden 403, conflicts 409, invalid inputs 422.

Additional endpoints: `POST /import/csv` accepts raw UTF-8 CSV (incident schema columns, JSON-encoded `required_resources`/`capabilities`); `PATCH /users/{id} {username?,role?,password?}` and `DELETE /users/{id}` admin only; `POST /auth/password {current_password,new_password}`; `PATCH /warehouses/{id} {capacity?,name?}` and `POST /warehouses/{id}/storage {action:'store'|'release',quantity,label?}` resource-manager/admin. Warehouse storage is an independent volume demonstration and does not change dispatch consumable stock.

Escalation revalidation: `POST /incidents/{id}/transition {"status":"VALIDATING","release_assignment":true}` explicitly confirms releasing an assigned escalated incident's team and reserved resources before restarting validation. Without confirmation the assigned restart returns 409; an unassigned escalation needs only `status`. Returning an assigned escalation directly to PENDING is rejected. Re-triage and a new operator-approved dispatch are required.

Simulation duration: new and legacy scenarios default to continuous running (`auto_stop:false`), so elapsed time is not capped at 3600 seconds. `POST /simulation/control {"action":"configure","auto_stop":true,"duration":7200}` enables an optional timed end at 7200 elapsed seconds; set `auto_stop:false` to disable it. End limits must be 60..86400 seconds, and enabling a timed end at/before the current clock is rejected. Settings changes preserve clock/assignments. Reset preserves the selected mode and duration. Timed runs clamp at their end; Start/Resume requires switching to Continuous, extending the limit or resetting after a timed completion. Scenario generation also accepts `auto_stop` (default false) with `duration`.
