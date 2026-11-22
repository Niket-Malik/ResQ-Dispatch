# Operating systems viva guide and synopsis mapping

## Why incidents can be jobs

For the scheduling laboratory, an incident is a job with an arrival time, service duration and priority. A rescue team is modeled as a worker. That mapping makes queueing, preemption, fairness and utilization visible, but an educational scheduler does not establish a medically appropriate real response order. Operational dispatch separately checks responder capabilities, resources and road reachability, and requires operator approval.

## Scheduling policies

| Policy | Selection rule | Main teaching point |
| --- | --- | --- |
| FCFS | Earliest ready arrival | Simple and stable; long jobs can delay short jobs |
| SJF | Shortest ready duration, nonpreemptive | Reduces waiting in suitable workloads; may postpone long jobs |
| Priority | Lowest numeric effective priority | Urgency ranking and aging |
| Round Robin | FIFO rotation with fixed quantum | Fair sharing and context-switch tradeoff |
| SRTF | Smallest remaining duration, preemptive | Newly arrived shorter work can interrupt current work |
| Preemptive Priority | Highest effective priority at each decision | Urgent arrivals can interrupt less urgent work |
| MLFQ | Multiple feedback queues with increasing quantum | Responsiveness, demotion and aging |

The engine supports multiple workers, arrivals, quantum, context-switch overhead and aging where relevant. Intervals are half-open `[start,end)`. For each job:

```text
turnaround = completion − arrival
waiting    = turnaround − service
response   = first execution − arrival
throughput = completed jobs / makespan
utilization (%) = useful service / (workers × makespan) × 100
```

Waiting includes context-switch delay; useful utilization excludes switch overhead. The starvation indicator is a documented classroom threshold rather than a proof of permanent starvation. The engine tests compare metrics with actual emitted Gantt segments.

## Synchronization

The native producer feeds a bounded queue. Worker threads wait on counting semaphores; mutexes protect shared ownership and logs. Shutdown uses explicit termination records and joins, and cancellation stops further production while reporting remaining jobs. Ubuntu builds use pthreads/POSIX primitives; Windows compatibility builds use native Windows primitives. The concurrency result reports violations, exactly-once processing and resource release. This model is distinct from database transaction safety in the web service.

## Banker's safety algorithm

Need = Maximum − Allocation. Begin with Work = Available. Find an unfinished process whose Need does not exceed Work componentwise, simulate its completion by adding Allocation to Work, and repeat. If every process can finish, a safe sequence exists. A request is tentatively granted only if it is within Need and Available and the resulting state remains safe; otherwise it is rolled back.

A safe state means at least one completion order exists under declared maximum claims. An unsafe state does not prove that a deadlock has already happened. The model requires meaningful maximum claims; arbitrary emergency demands do not automatically satisfy that premise.

## Deadlock

The laboratory accepts a wait-for graph of single-instance exclusive resources. A directed cycle identifies a deadlock in that model. The returned cycle names affected tasks. Simulated recovery removes one cycle dependency; rerun detection to ensure another cycle is not still present. It never terminates a real process. A general resource-allocation-graph conversion and multi-instance deadlock solver are outside this endpoint's implemented model.

## Capacity allocation

First Fit selects the first sufficient bin. Best Fit chooses the smallest sufficient remaining capacity. Worst Fit selects the largest. Next Fit resumes its search from the last successful bin. Groups are not split, and remaining capacity is reusable. Unallocated groups and remaining bin capacities are explicit.

The educational fragmentation ratio is `1 − largest free bin / total free capacity`; it describes this bin model only. Unoccupied shelter capacity is not inherently waste. Operational shelter placement separately checks capacity, accessibility and facilities instead of treating a memory allocator as a complete suitability model.

## Disk scheduling and routing

FCFS, SSTF, SCAN and C-SCAN operate on a one-dimensional cylinder model. SCAN visits an endpoint before reversal when requests remain on the opposite side. C-SCAN includes wrap movement. Their cost is total head movement, not kilometers or emergency travel time.

Dijkstra and A* route on a separate weighted road graph. Blocked/inaccessible edges are excluded. A* uses a lower-bound heuristic scaled from edge traversal times, preserving admissibility. A shortest route for one pair of nodes does not solve a constrained multi-vehicle routing problem.

## Feature-to-synopsis mapping

| Requested topic | Implementation location | Scope and evidence |
| --- | --- | --- |
| Seven scheduling policies | `cpp-engine/src/main.cpp` | Actual C++ schedules and computed metrics; tests and local benchmarks |
| pthreads / semaphores / mutexes | C++ concurrency operation | POSIX implementation on Ubuntu; Windows fallback branch verified on original host |
| Banker's algorithm | C++ banker operation | Matrix safety and tentative resource-request checks |
| Deadlock management | C++ deadlock operation | Single-instance wait-for graph and simulated dependency recovery |
| Memory allocation | C++ allocate operation | Four fit policies, bin capacity and model-specific fragmentation |
| Disk scheduling | C++ disk operation | FCFS, SSTF, SCAN and C-SCAN on a cylinder model |
| Graph routing | C++ route operation and backend integration | Dijkstra/A*, blocked roads and travel-time costs |
| Persistent application | `backend/app/models.py` | SQLite relational operational tables plus supporting typed records |
| Concurrent dispatch safety | Backend lock, transactions and tests | Single-process local server; do not infer multi-service coordination |
| Live command center | `frontend/src/` | Incident selection, map and operator workflow connected to API state |
| Simulation | `backend/app/service.py`, `main.py` | Authoritative synthetic clock and lifecycle events; not a physical disaster model |
| What-if analysis | Backend `/what-if` | Saved independent scheduling/demand comparison, not full operational fleet optimization |
| Reports | Backend `/reports/{format}` | Current-state CSV/JSON/PDF; no claim of every specialized report template |
| Warehouse management | Backend warehouse endpoints | Capacity controls and audited storage/release; independent of dispatch consumable stock |
| Real emergency use | None | Explicitly excluded; synthetic educational decision support |

The detailed verification report is [../TESTING.md](../TESTING.md). Source existence, test execution, browser verification and platform portability are separate claims and should be discussed separately during a demonstration.
