# ResQ C++17 operating-system algorithm engine

This executable is the calculation layer, not an emergency service. All inputs are synthetic. It reads **one JSON object** from standard input, writes **one JSON object** to standard output, and exits. Algorithms are implemented in `src/main.cpp`; the bundled MIT-licensed nlohmann/json 3.11.3 header handles only JSON serialization.

## Build and verify

Ubuntu prerequisites: `sudo apt install build-essential cmake python3`.

```sh
cmake -S cpp-engine -B cpp-engine/build
cmake --build cpp-engine/build -j2
python3 cpp-engine/tests/test_engine.py
python3 cpp-engine/tests/benchmark.py
```

Without CMake:

```sh
mkdir -p cpp-engine/build
g++ -std=c++17 -O2 -pthread -I cpp-engine/include cpp-engine/src/main.cpp -o cpp-engine/build/resq-engine
```

The backend invokes `cpp-engine/build/resq-engine` on Ubuntu and `resq-engine.exe` on Windows. The Windows compatibility build uses Win32 threads, critical sections and semaphores; Ubuntu uses actual pthread workers, mutexes, a pthread condition variable and POSIX counting semaphores. No Linux runtime verification was possible on the original Windows host because no WSL distribution was installed.

## Protocol

Every success includes `engine: "C++17"` and measured `execution_ms`. Failure returns `{ "error": "reason", "engine": "C++17" }` with exit code 1. The Python caller must apply its own process timeout and reject errors. Inputs are bounded; scheduling uses integer simulated time units. Lower numeric priority is more urgent. IDs may be strings or numbers and are normalized to strings.

### Scheduling

```json
{"operation":"schedule","algorithm":"SRTF","jobs":[{"id":"A","arrival":0,"burst":8,"priority":3},{"id":"B","arrival":1,"burst":4,"priority":1}],"workers":2,"quantum":2,"aging":10,"context_switch":0}
```

Policies: `FCFS`, `SJF`, `PRIORITY`, `RR`, `SRTF`, `PREEMPTIVE_PRIORITY`, `MLFQ`. Arrivals and service durations are integer units; duration must be positive. `workers` supports 1–300, `quantum` is positive, `aging: 0` disables aging, and context overhead is a nonnegative integer. Nonpreemptive priority and preemptive priority use accumulated ready waiting divided by the aging interval to reduce effective priority. MLFQ has three feedback queues with 1x/2x/4x quantum, demotion on quantum exhaustion, ready-wait aging, and preemption by higher queues. Equal ranked choices use stable input/arrival ordering. RR rotates a FIFO ready queue.

Output: `gantt: [{job,worker,start,end}]`, per-job `jobs: [{id,arrival,burst,start,completion,waiting,turnaround,response}]`, and `metrics` containing `average_waiting`, `average_turnaround`, `average_response`, `throughput`, `utilization`, `makespan`, `starvation_count`. Context segments have job `CONTEXT`; job IDs should avoid that reserved value. An interval is half-open `[start,end)`. Waiting = completion − arrival − service; turnaround = completion − arrival; response = first execution − arrival. Waiting includes switch delay. Throughput is jobs/makespan. Utilization is useful job service divided by workers × makespan, expressed as a percentage, and excludes switch overhead. Starvation indicators count jobs waiting longer than max(30, 5 × service); this is a classroom diagnostic threshold, not a validated dispatch rule.

### Banker's algorithm

```json
{"operation":"banker","available":[3,3,2],"maximum":[[7,5,3],[3,2,2],[9,0,2],[2,2,2],[4,3,3]],"allocation":[[0,1,0],[2,0,0],[3,0,2],[2,1,1],[0,0,2]],"request":{"process":1,"resources":[1,0,2]}}
```

`request` is optional. Output: `safe`, `safe_sequence` (zero-based process indexes), `need`, `available`, `allocation`, `request_granted` (null without a request), `reason`. Invalid dimensions, negative values and allocations above maximum are rejected. An unavailable, over-claim or unsafe request does not alter the returned allocation. Maximum claims must have meaningful finite definitions; this is not applied indiscriminately to emergency tasks.

### Deadlock

```json
{"operation":"deadlock","graph":{"T1":["T2"],"T2":["T1"]},"recover":true}
```

Input is a **wait-for graph for single-instance exclusive resources**. Output: `deadlocked`, `cycle` (closed path), `blocked_tasks` (cycle members), `graph`, `recovery`. Recovery removes one dependency from the first discovered cycle in the returned simulated graph; rerun with `recover:false` to verify the resulting state and detect other independent cycles. Nothing outside the in-memory model is terminated or modified. Resource-allocation-graph conversion and multi-instance deadlock detection are not claimed by this endpoint.

### Capacity allocation

```json
{"operation":"allocate","algorithm":"BEST_FIT","capacities":[100,500,200,300,600],"demands":[212,417,112,426]}
```

Policies: `FIRST_FIT`, `BEST_FIT`, `WORST_FIT`, `NEXT_FIT`. Groups are not split; remaining bin capacity can be reused. Next fit resumes searching at the last successful bin. Output: `placements: [{demand,shelter,quantity}]`, `remaining`, `unallocated: [{demand,quantity,reason}]`, `total_capacity`, `used_capacity`, `wasted_space` (legacy field meaning remaining capacity), `largest_free_block`, `external_fragmentation` (1 − largest free bin / total free capacity). This is a capacity-bin educational model; unoccupied capacity is not intrinsically wasted, and the ratio is only a model-specific fragmentation indicator. Shelter accessibility/facilities must be enforced by the application before allocation.

### Disk scheduling

```json
{"operation":"disk","algorithm":"C_SCAN","requests":[98,183,37,122,14,124,65,67],"head":53,"max_cylinder":199,"direction":"up"}
```

Policies: `FCFS`, `SSTF`, `SCAN`, `C_SCAN` (`C-SCAN` normalizes correctly). Output: serviced `order`, complete travel `path` including required endpoints/wrap, `total_movement`. SCAN travels to the physical boundary before reversing if requests remain on the other side; C-SCAN wrap movement is included. This is unrelated to geographic routing.

### Synthetic graph routing

```json
{"operation":"route","algorithm":"DIJKSTRA","nodes":[{"id":"a","x":0,"y":0},{"id":"b","x":1,"y":0}],"edges":[{"id":"ab","source":"a","target":"b","distance":2,"travel_time":3,"blocked":false,"accessibility":["ambulance","rescue"]}],"start":"a","goal":"b","vehicle":"ambulance"}
```

Policies: `DIJKSTRA`, `A*` (or `ASTAR`/`A_STAR`). Edges are bidirectional unless `directed:true`. Negative weights are rejected. `vehicle` is optional; an edge's `accessibility` list is enforced when both are provided. Blocked roads are skipped. Output: `reachable`, `path`, `edge_ids`, `distance`, `travel_time` (null if unreachable), `visited`, `rejected_edges`, `reason`. A* uses Euclidean coordinates scaled by the minimum edge-time/Euclidean-length ratio to keep its heuristic admissible. Missing coordinates force a zero heuristic. No external route or map service is used. This solves shortest travel-time paths, not full multi-vehicle optimization.

### Concurrency

```json
{"operation":"concurrency","jobs":100,"workers":8,"resources":2,"cancel_after":75}
```

A producer feeds a bounded queue and actual worker threads use semaphores and mutex-protected resource slots. Closing the queue wakes workers once queued work is drained. Scoped thread ownership joins all started workers, including if a later thread fails to start. `cancel_after` stops production after that number of jobs and reports remaining jobs as cancelled. Output: `completed`, `cancelled`, `peak_allocations`, `violations`, `resources_released`, `exactly_once`, ordered `activity` and `implementation`. Every reserve/release is recorded. This demonstration tests the native thread pool; application database transactions provide independent API-level safety.

## Verification evidence

`tests/test_engine.py` verifies known scheduling results, per-worker and per-job Gantt consistency for all seven policies with multiple workers and overhead, banker's safety and request rollback, deadlock recovery, all allocation policies, four disk algorithms, shortest paths and blocked-road rerouting, simultaneous native worker execution and graceful cancellation.

`tests/benchmark.py` runs all seven scheduling policies at 50, 100, 500 and 1,000 jobs with four workers and writes actual local measurements to `tests/benchmark-results.json`. Wall milliseconds include process launch, computation and JSON transfer; engine milliseconds are measured inside C++. Both are distinct from simulated response time. Re-run on the presentation machine for representative results.
