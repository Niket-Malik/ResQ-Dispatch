# Demonstration workflows

All steps use synthetic records. Sign in as `admin` for the complete local demonstration, or use the appropriate scoped demo account to demonstrate backend authorization.

## A. Incident to completed response

1. Use the queue's plus button to create an incident. Supply a location, description, severity, affected count and network node.
2. Select the new card. For a manual demonstration, pause the simulation first; a running simulation automatically moves newly arrived incidents into VALIDATING. In Triage, use Advance validation for NEW → VALIDATING → TRIAGED → PENDING. The panel shows the current status and next stage.
   Already-pending seeded incidents show Continue to dispatch. Assigned/En Route/On Site incidents show View response progress; their validation is already complete. Closed incidents link to History.
   Escalated incidents show Restart validation. If a team is assigned, confirm the dialog to release the team and reserved resources before returning to VALIDATING; Keep current response cancels that restart. After re-triage, generate and approve a new dispatch plan.
3. Generate a dispatch recommendation. Review capability checks, supplies, rejected alternatives and the proposed route.
4. Approve the recommendation. Confirm the team becomes unavailable and stock is reserved.
5. Update ASSIGNED → EN_ROUTE → ON_SITE → COMPLETED in Dispatch, or let the server simulation progress a valid approved assignment.
6. Confirm team/resource release and download a scenario report. Inspect History and Audit Logs for the decision trail.

## B. Disaster and constrained capacity

1. Generate a flood scenario with a chosen count and seed. Generation preserves the previous scenario.
2. Inspect critical incidents, blocked roads, team capabilities and available supplies.
3. Review and approve a feasible dispatch. An infeasible plan must explain its constraint.
4. Open Shelters and allocate a group. Try a capacity-exceeding request and confirm it is rejected.
5. Run or step the simulation, inspect changes and export the scenario.

Simulation now defaults to Continuous mode, including saved scenarios created before this option existed. It keeps advancing beyond 60 minutes until Pause or Stop is selected. The toolbar shows HH:MM:SS after one hour. To intentionally end a run, open Simulation, choose Timed mode, set its end in elapsed minutes and save. A previously completed one-hour run can continue using Start/Resume without resetting its records. Reset preserves the selected run mode and timed duration.

## C. Competing dispatchers

Use the automated backend concurrency test rather than relying on sequential browser clicks. It sends competing requests for one exclusive team and checks that one succeeds while the other receives a conflict, with consistent stock and assignment state. The native C++ concurrency lab is a separate producer/consumer exercise.

## D. Deadlock demonstration

Open OS Algorithm Lab, select Deadlock and run the editable dependency graph. Inspect the reported cycle and affected tasks. Run the engine's simulated recovery option on the same graph and verify the result is no longer blocked. This manipulates simulated graph data and never terminates external processes.

## E. Route replanning

Compute a route from a chosen start node to an incident. Enable road editing on the map, block an edge and recompute. Compare paths/costs. If the destination becomes unreachable, the route result should say so; do not interpret a missing route as a valid dispatch path.

## F. What-if comparison

Open Analytics or the comparison controls, increase teams or incident load and execute an alternative. Review baseline/modified scheduling metrics and demand estimates. The baseline operational scenario remains unchanged. This is an educational scheduling/demand comparison, not a complete multi-vehicle disaster optimization solver.

## G. Computed OS output

Open OS Algorithm Lab, choose a scheduling policy and run the C++ engine. Change burst times or quantum and rerun. Confirm the Gantt segments and metrics change accordingly. Use the known-result tests to verify timing definitions independently.

## H. Persistence

Create an incident and an approved assignment. Stop the service and restart using the same database. Sign in again if needed and verify records, assignment and stock remain consistent. Review the saved scenario; start or resume simulation deliberately rather than assuming a restarted process is already running.

An assigned incident can continue its approved response while escalated. To return it to triage instead, choose Restart validation and confirm release of the team and reservation. A selected completed or cancelled incident remains visible on the map. Choosing a different incident clears the previous route. A shelter group can return after release, and both visits remain in the assignment history.
