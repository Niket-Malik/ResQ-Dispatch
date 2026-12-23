import LabVisuals from "./LabVisuals";
import { useState } from "react";
import {
  Activity,
  BarChart3,
  Check,
  ChevronRight,
  Download,
  GitBranch,
  House,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Route,
  Shield,
  Square,
  StepForward,
  Truck,
  Users,
  Zap,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
} from "recharts";
import {
  api,
  Badge,
  Empty,
  Field,
  JsonRun,
  Modal,
  Submit,
  label,
  time,
} from "./lib";
const COLORS = [
  "#46dbe5",
  "#fa6d7d",
  "#f7b75b",
  "#8e8bf4",
  "#45c5a0",
  "#5f91cc",
];
export default function Workspace({
  page,
  data,
  act,
  setPage,
  selectIncident,
  setModal,
}: any) {
  const [result, setResult] = useState<any>(null),
    [dialog, setDialog] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState(""),
    [algorithm, setAlgorithm] = useState("FCFS"),
    [lab, setLab] = useState("Scheduling"),
    [quantum, setQuantum] = useState(3),
    [workers, setWorkers] = useState(2),
    [objective, setObjective] = useState("average_waiting"),
    [whatIf, setWhatIf] = useState<any>(null),
    [comparisons, setComparisons] = useState<any[]>([]);
  const incidents = data.incidents || [],
    teams = data.teams || [],
    resources = data.resources || [],
    shelters = data.shelters || [],
    roads = data.roads || [],
    nodes = data.nodes || [];
  const call = async (path: string, body?: any, method?: string) => {
    setError("");
    setBusy(true);
    try {
      return await act(path, body, method);
    } catch (e: any) {
      setError(e.message);
      return null;
    } finally {
      setBusy(false);
    }
  };
  const runLab = async (payload: any) => {
    const r = await call("/algorithms/run", payload);
    if (r) setResult(r);
    return r;
  };
  const severityData = ["CRITICAL", "HIGH", "MEDIUM", "LOW"].map((name) => ({
      name,
      value: incidents.filter((i: any) => i.severity === name).length,
    })),
    statusData = Array.from(new Set(incidents.map((i: any) => i.status))).map(
      (name: any) => ({
        name: label(name),
        value: incidents.filter((i: any) => i.status === name).length,
      }),
    );
  const titles: Record<string, string> = {
    Incidents: "Manage the response, from first report to resolution.",
    "Dispatch Planner":
      "Review resource-safe recommendations before committing a response.",
    Resources: "One shared inventory. Every allocation accounted for.",
    Shelters:
      "Place people safely, within real capacity and facility constraints.",
    "Route Planning":
      "Explore the local road graph and respond to changing restrictions.",
    "OS Algorithm Lab":
      "Real C++ algorithms. Inspectable inputs. Computed results.",
    Simulation:
      "Control the authoritative scenario clock and inspect operations.",
    Analytics: "Understand the response using persisted operational records.",
    Reports: "Export the scenario, assumptions and recorded decisions.",
    "Audit Logs": "An accountable record of every operational change.",
    Administration:
      "Configure local access, priority weights and synthetic scenarios.",
  };
  return (
    <section className="workspace">
      <header className="workspace-heading">
        <div>
          <div className="eyebrow">RESQ DISPATCH / {page.toUpperCase()}</div>
          <h2>{page}</h2>
          <p>{titles[page]}</p>
        </div>
        <Badge tone="cyan">{data.scenario?.name || "Active scenario"}</Badge>
      </header>
      {error && (
        <div className="inline-error" role="alert">
          {error}
        </div>
      )}
      {page === "Incidents" && (
        <>
          <div className="section-toolbar">
            <input
              aria-label="Search incident management"
              placeholder="Search ID, type or location…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button className="primary" onClick={() => setModal("incident")}>
              <Plus size={15} /> Create incident
            </button>
            <button onClick={() => setDialog("import")}>Import JSON</button>
          </div>
          <div className="panel table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Incident</th>
                  <th>Location</th>
                  <th>Severity</th>
                  <th>Status</th>
                  <th>Affected</th>
                  <th>Team</th>
                  <th>Priority</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {incidents
                  .filter((i: any) =>
                    `${i.id} ${i.type} ${i.location}`
                      .toLowerCase()
                      .includes(search.toLowerCase()),
                  )
                  .map((i: any) => (
                    <tr key={i.id}>
                      <td>
                        <b>{i.title || i.type}</b>
                        <small className="mono">{i.id}</small>
                      </td>
                      <td>{i.location}</td>
                      <td>
                        <Badge
                          tone={
                            i.severity === "CRITICAL"
                              ? "red"
                              : i.severity === "HIGH"
                                ? "amber"
                                : "cyan"
                          }
                        >
                          {i.severity}
                        </Badge>
                      </td>
                      <td>
                        {Number(i.arrival_time || 0) >
                        Number(data.simulation?.clock || 0) ? (
                          <>
                            <Badge tone="muted">Scheduled</Badge>
                            <small>
                              Arrival at {Math.ceil(i.arrival_time)}s
                            </small>
                          </>
                        ) : (
                          label(i.status)
                        )}
                      </td>
                      <td>{i.affected}</td>
                      <td>{i.assigned_team || "Unassigned"}</td>
                      <td>{Number(i.priority_score).toFixed(1)}</td>
                      <td>
                        <button
                          className="text-button"
                          onClick={() => selectIncident(i)}
                        >
                          Inspect <ChevronRight size={12} />
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {page === "Dispatch Planner" && (
        <div className="planner-layout">
          <div className="panel">
            <PanelTitle
              title="Pending response queue"
              meta="OPERATOR APPROVAL REQUIRED"
            />
            {incidents
              .filter((i: any) =>
                ["TRIAGED", "PENDING", "ESCALATED"].includes(i.status),
              )
              .sort((a: any, b: any) => b.priority_score - a.priority_score)
              .map((i: any) => (
                <div className="planner-item" key={i.id}>
                  <div>
                    <Badge tone={i.severity === "CRITICAL" ? "red" : "amber"}>
                      {i.severity}
                    </Badge>
                    <h3>{i.title || i.type}</h3>
                    <p>
                      {i.location} · {i.affected} affected ·{" "}
                      {i.service_duration} min service
                    </p>
                  </div>
                  <button
                    onClick={async () => {
                      const r = await call(`/incidents/${i.id}/recommend`, {});
                      if (r) setResult(r);
                    }}
                  >
                    Plan response <GitBranch size={14} />
                  </button>
                </div>
              ))}
          </div>
          <div className="panel">
            <PanelTitle
              title="Recommendation review"
              meta="EXPLAINABLE ALLOCATION"
            />
            {result?.incident_id ? (
              <>
                <h3>{result.team_id || "No compatible team"}</h3>
                <Badge tone={result.feasible ? "green" : "red"}>
                  {result.feasible ? "FEASIBLE" : "BLOCKED"}
                </Badge>
                <p className="subtle">{result.explanation}</p>
                <div className="plan-stats">
                  <span>
                    Estimated travel
                    <b>
                      {Number(result.estimated_minutes || 0).toFixed(1)} min
                    </b>
                  </span>
                  <span>
                    Scheduling score
                    <b>{Number(result.score || 0).toFixed(1)}</b>
                  </span>
                </div>
                <button
                  className="primary full"
                  disabled={!result.feasible || busy}
                  onClick={async () => {
                    if (
                      await call(`/incidents/${result.incident_id}/dispatch`, {
                        team_id: result.team_id,
                        recommendation_id: result.id,
                      })
                    )
                      setResult(null);
                  }}
                >
                  Approve & reserve resources
                </button>
                <button
                  className="full"
                  onClick={async () => {
                    if (
                      await call(`/recommendations/${result.id}/reject`, {
                        reason: "Rejected by reviewing operator",
                      })
                    )
                      setResult(null);
                  }}
                >
                  Reject plan
                </button>
                <pre className="result-json" tabIndex={0} role="region" aria-label="JSON result">
                  {JSON.stringify(result.rejected || [], null, 2)}
                </pre>
              </>
            ) : (
              <Empty>
                Generate a plan from the pending queue. New incidents need
                validation and triage first.
              </Empty>
            )}
          </div>
        </div>
      )}
      {page === "Resources" && (
        <>
          <div className="stat-row">
            <Stat
              label="RESPONSE TEAMS"
              value={teams.length}
              detail={`${teams.filter((t: any) => t.available).length} available`}
              icon={<Users />}
            />
            <Stat
              label="SUPPLY UNITS"
              value={resources.reduce(
                (s: number, r: any) => s + r.available,
                0,
              )}
              detail="Available inventory"
              icon={<Truck />}
            />
            <Stat
              label="RESERVED UNITS"
              value={resources.reduce(
                (s: number, r: any) => s + r.total - r.available,
                0,
              )}
              detail="Active allocations"
              icon={<Shield />}
            />
          </div>
          <div className="section-toolbar">
            <h3>Resource inventory</h3>
            <button onClick={() => setDialog("resource")}>
              <Plus size={14} /> Add resource
            </button>
            <button onClick={() => setDialog("team")}>
              <Plus size={14} /> Add team
            </button>
          </div>
          <div className="resource-cards">
            {resources.map((r: any) => (
              <div className="panel resource-card" key={r.id}>
                <div className="resource-card-heading">
                  <Truck size={20} />
                  <Badge tone={r.available < r.total * 0.2 ? "red" : "green"}>
                    {r.available < r.total * 0.2 ? "LOW STOCK" : "AVAILABLE"}
                  </Badge>
                </div>
                <h3>{r.name}</h3>
                <p>{label(r.category)}</p>
                <div className="inventory-count">
                  {r.available}
                  <span>/ {r.total} units available</span>
                </div>
                <div className="progress">
                  <i
                    style={{
                      width:
                        (r.total ? (r.available / r.total) * 100 : 0) + "%",
                    }}
                  />
                </div>
                <button
                  className="text-button"
                  onClick={() => {
                    setResult(r);
                    setDialog("stock");
                  }}
                >
                  Adjust inventory <ChevronRight size={12} />
                </button>
              </div>
            ))}
          </div>
          <div className="panel table-wrap">
            <PanelTitle title="Response teams" meta="EXCLUSIVE ASSIGNMENT" />
            <table>
              <thead>
                <tr>
                  <th>Team</th>
                  <th>Capabilities</th>
                  <th>Status</th>
                  <th>Assignment</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {teams.map((t: any) => (
                  <tr key={t.id}>
                    <td>
                      <b>{t.name}</b>
                      <small>{t.id}</small>
                    </td>
                    <td>{(t.capabilities || []).join(", ")}</td>
                    <td>
                      <Badge tone={t.available ? "green" : "amber"}>
                        {t.available ? "Available" : "Unavailable"}
                      </Badge>
                    </td>
                    <td>{t.assigned_incident || "—"}</td>
                    <td>
                      <button
                        disabled={!!t.assigned_incident}
                        onClick={() =>
                          call(
                            "/teams/" + t.id,
                            { available: !t.available },
                            "PATCH",
                          )
                        }
                      >
                        {t.available ? "Mark unavailable" : "Return to service"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="panel">
            <PanelTitle title="Warehouses" meta="SEPARATE STORAGE LOCATIONS" />
            <div className="resource-cards">
              {(data.warehouses || []).map((w: any) => (
                <div key={w.id}>
                  <h3>{w.name}</h3>
                  <p className="subtle">
                    Storage capacity: {w.capacity} · Used:{" "}
                    {w.used || w.occupancy || 0}
                  </p>
                  <p className="subtle">{w.location || w.id}</p>
                  <button
                    onClick={() => {
                      setResult(w);
                      setDialog("warehouse");
                    }}
                  >
                    Manage storage
                  </button>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
      {page === "Shelters" && (
        <>
          <div className="stat-row">
            <Stat
              label="TOTAL CAPACITY"
              value={shelters.reduce((s: number, r: any) => s + r.capacity, 0)}
              detail="People across operational shelters"
              icon={<House />}
            />
            <Stat
              label="CURRENT OCCUPANCY"
              value={shelters.reduce((s: number, r: any) => s + r.occupancy, 0)}
              detail="Persisted group assignments"
              icon={<Users />}
            />
            <Stat
              label="AVAILABLE PLACES"
              value={shelters.reduce(
                (s: number, r: any) => s + r.capacity - r.occupancy,
                0,
              )}
              detail="Subject to suitability constraints"
              icon={<Shield />}
            />
          </div>
          <div className="resource-cards">
            {shelters.map((s: any) => (
              <div className="panel shelter-card" key={s.id}>
                <div className="resource-card-heading">
                  <House size={22} />
                  <Badge
                    tone={s.occupancy / s.capacity > 0.9 ? "red" : "green"}
                  >
                    {label(s.status)}
                  </Badge>
                </div>
                <h3>{s.name}</h3>
                <p>
                  {s.accessible
                    ? "Wheelchair accessible"
                    : "Limited accessibility"}
                </p>
                <div className="inventory-count">
                  {s.occupancy}
                  <span>/ {s.capacity} places occupied</span>
                </div>
                <div className="progress">
                  <i
                    style={{ width: (s.occupancy / s.capacity) * 100 + "%" }}
                  />
                </div>
                <div className="tag-row">
                  {(s.facilities || []).map((f: any) => (
                    <Badge key={f}>{label(f)}</Badge>
                  ))}
                </div>
                <button
                  className="primary full"
                  onClick={() => {
                    setResult(s);
                    setDialog("shelter");
                  }}
                >
                  <Plus size={14} /> Allocate a group
                </button>
                <button
                  className="text-button"
                  onClick={() => {
                    setResult(s);
                    setDialog("capacity");
                  }}
                >
                  Edit shelter capacity
                </button>
              </div>
            ))}
          </div>
          <div className="panel">
            <PanelTitle
              title="Shelter assignments"
              meta="CAPACITY-SAFE GROUP PLACEMENT"
            />
            {(data.shelter_assignments || []).filter((a: any) => a.active)
              .length ? (
              <div className="table-scroll" tabIndex={0} role="region" aria-label="Active shelter assignments">
                <table>
                  <thead>
                    <tr>
                      <th>Group</th>
                      <th>Shelter</th>
                      <th>People</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {data.shelter_assignments
                      .filter((a: any) => a.active)
                      .map((a: any) => (
                        <tr key={a.id}>
                          <td>{a.group_id}</td>
                          <td>{a.shelter_id}</td>
                          <td>{a.people}</td>
                          <td>
                            <button
                              onClick={() =>
                                call(
                                  "/shelter-assignments/" + a.id,
                                  undefined,
                                  "DELETE",
                                )
                              }
                            >
                              Release places
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="subtle">
                Allocations are recorded by group. Use a shelter above to place
                a group.
              </p>
            )}
          </div>
        </>
      )}
      {page === "Route Planning" && (
        <div className="planner-layout">
          <div className="panel">
            <PanelTitle
              title="Road network route search"
              meta="DIJKSTRA / A*"
            />
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                let r = await call("/routes", {
                  start: f.get("start"),
                  goal: f.get("goal"),
                  algorithm: f.get("algorithm"),
                });
                if (r) setResult(r);
              }}
            >
              {["start", "goal"].map((k) => (
                <Field key={k} label={label(k) + " node"}>
                  <select
                    name={k}
                    defaultValue={
                      k === "goal" ? nodes[nodes.length - 1]?.id : nodes[0]?.id
                    }
                  >
                    {nodes.map((n: any) => (
                      <option key={n.id} value={n.id}>
                        {n.name || n.id}
                      </option>
                    ))}
                  </select>
                </Field>
              ))}
              <Field label="Search algorithm">
                <select name="algorithm">
                  <option value="dijkstra">Dijkstra</option>
                  <option value="astar">A* search</option>
                </select>
              </Field>
              <Submit busy={busy}>
                <Route size={15} /> Calculate network route
              </Submit>
            </form>
            {result?.reachable === false && (
              <div className="inline-error">
                Destination unreachable.{" "}
                {result.reason || "All compatible routes are restricted."}
              </div>
            )}
            {result?.path && result.reachable !== false && (
              <>
                <div className="plan-stats">
                  <span>
                    Distance<b>{Number(result.distance || 0).toFixed(2)} km</b>
                  </span>
                  <span>
                    Travel estimate
                    <b>
                      {Number(result.travel_time || result.cost || 0).toFixed(
                        1,
                      )}{" "}
                      min
                    </b>
                  </span>
                </div>
                <p className="subtle">
                  {result.path.map((p: any) => p.id || p).join(" → ")}
                </p>
              </>
            )}
            <svg viewBox="0 0 1000 1000" className="network-graph">
              {roads.map((r: any) => {
                let a = nodes.find((n: any) => n.id === r.source),
                  b = nodes.find((n: any) => n.id === r.target);
                return a && b ? (
                  <line
                    key={r.id}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={
                      r.blocked
                        ? "#f66d7a"
                        : result?.edge_ids?.includes(r.id)
                          ? "#51dce7"
                          : "#345263"
                    }
                    strokeWidth={result?.edge_ids?.includes(r.id) ? 9 : 5}
                  />
                ) : null;
              })}
              {nodes.map((n: any) => (
                <g key={n.id}>
                  <circle cx={n.x} cy={n.y} r="9" fill="#48cbd4" />
                  <text x={n.x + 12} y={n.y + 5} fill="#8da5b5" fontSize="16">
                    {n.id}
                  </text>
                </g>
              ))}
            </svg>
          </div>
          <div className="panel table-wrap">
            <PanelTitle
              title="Road restrictions"
              meta={`${roads.filter((r: any) => r.blocked).length} BLOCKED EDGES`}
            />
            <table>
              <thead>
                <tr>
                  <th>Edge</th>
                  <th>Connection</th>
                  <th>Cost</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {roads.map((r: any) => (
                  <tr key={r.id}>
                    <td>{r.id}</td>
                    <td>
                      {r.source} → {r.target}
                    </td>
                    <td>{Number(r.travel_time).toFixed(1)} min</td>
                    <td>
                      <Badge tone={r.blocked ? "red" : "green"}>
                        {r.blocked ? "Blocked" : "Open"}
                      </Badge>
                    </td>
                    <td>
                      <button
                        onClick={async () => {
                          await call(
                            "/roads/" + r.id,
                            { blocked: !r.blocked },
                            "PATCH",
                          );
                          setResult(null);
                        }}
                      >
                        {r.blocked ? "Unblock" : "Block"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {page === "OS Algorithm Lab" && (
        <>
          <div className="lab-tabs">
            {[
              "Scheduling",
              "Banker safety",
              "Deadlock",
              "Memory allocation",
              "Disk scheduling",
              "Synchronization",
            ].map((t) => (
              <button
                className={lab === t ? "active" : ""}
                key={t}
                onClick={() => {
                  setLab(t);
                  setResult(null);
                }}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="panel">
            <PanelTitle
              title={lab}
              meta={
                data.engine_available
                  ? "C++17 ENGINE CONNECTED"
                  : "BUILD THE C++ ENGINE TO RUN"
              }
            />
            {lab === "Scheduling" ? (
              <>
                <div className="algorithm-controls">
                  <Field label="Scheduling policy">
                    <select
                      value={algorithm}
                      onChange={(e) => setAlgorithm(e.target.value)}
                    >
                      {[
                        "FCFS",
                        "SJF",
                        "PRIORITY",
                        "RR",
                        "SRTF",
                        "PREEMPTIVE_PRIORITY",
                        "MLFQ",
                      ].map((a) => (
                        <option key={a}>{a}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Worker count">
                    <input
                      type="number"
                      min="1"
                      max="16"
                      value={workers}
                      onChange={(e) => setWorkers(Number(e.target.value))}
                    />
                  </Field>
                  <Field label="Time quantum">
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={quantum}
                      onChange={(e) => setQuantum(Number(e.target.value))}
                    />
                  </Field>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      runLab({
                        operation: "schedule",
                        algorithm,
                        workers,
                        quantum,
                        aging: 10,
                        context_switch: 0,
                        jobs: incidents
                          .slice(0, 1000)
                          .map((i: any) => ({
                            id: i.id,
                            arrival: Math.max(
                              0,
                              Math.ceil(Number(i.arrival_time || 0) / 60),
                            ),
                            burst: Math.max(1, Math.ceil(i.service_duration)),
                            priority: Math.max(
                              1,
                              101 - Math.round(i.priority_score),
                            ),
                          })),
                      })
                    }
                  >
                    <Play size={14} /> Run policy on scenario
                  </button>
                  <button
                    disabled={busy}
                    onClick={async () => {
                      let results = [];
                      for (const a of [
                        "FCFS",
                        "SJF",
                        "PRIORITY",
                        "RR",
                        "SRTF",
                        "PREEMPTIVE_PRIORITY",
                        "MLFQ",
                      ]) {
                        let r = await call("/algorithms/run", {
                          operation: "schedule",
                          algorithm: a,
                          workers,
                          quantum,
                          aging: 10,
                          jobs: incidents
                            .slice(0, 1000)
                            .map((i: any) => ({
                              id: i.id,
                              arrival: Math.max(
                                0,
                                Math.ceil(Number(i.arrival_time || 0) / 60),
                              ),
                              burst: Math.ceil(i.service_duration),
                              priority: Math.max(
                                1,
                                101 - Math.round(i.priority_score),
                              ),
                            })),
                        });
                        if (r) results.push({ name: a, ...r.metrics });
                      }
                      setComparisons(results);
                    }}
                  >
                    <BarChart3 size={14} /> Compare all policies
                  </button>
                </div>
                <p className="subtle">
                  Each incident is a job; duration is a simulated burst in
                  minutes. Lower numeric priority runs first. Policy comparison
                  uses the same scenario and two or more simulated response
                  workers. These are educational schedules, separate from live
                  dispatch.
                </p>
                {result?.metrics && (
                  <>
                    <div className="stat-row">
                      {[
                        ["average_waiting", "AVG WAIT (MIN)"],
                        ["average_turnaround", "AVG TURNAROUND (MIN)"],
                        ["average_response", "AVG RESPONSE (MIN)"],
                        ["utilization", "WORKER UTILIZATION"],
                      ].map(([k, n]) => (
                        <Stat
                          key={k}
                          label={n}
                          value={Number(result.metrics[k] || 0).toFixed(2)}
                          detail="Computed from simulated schedule"
                        />
                      ))}
                    </div>
                    <h3>Computed Gantt timeline</h3>
                    <div className="gantt-scroll" tabIndex={0} role="region" aria-label="Scheduling timeline">
                      {Array.from({ length: workers }, (_, w) => (
                        <div className="gantt-row" key={w}>
                          <span>Worker {w + 1}</span>
                          <div>
                            {(result.gantt || [])
                              .filter((g: any) => g.worker === w)
                              .map((g: any, i: number) => (
                                <i
                                  title={`${g.job}: ${g.start}–${g.end} min`}
                                  key={i}
                                  style={{
                                    left:
                                      (g.start / result.metrics.makespan) *
                                        100 +
                                      "%",
                                    width:
                                      ((g.end - g.start) /
                                        result.metrics.makespan) *
                                        100 +
                                      "%",
                                    background: COLORS[i % COLORS.length],
                                  }}
                                >
                                  {g.job}
                                </i>
                              ))}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="gantt-axis">
                      <span>0 min</span>
                      <span>{result.metrics.makespan} min simulated</span>
                    </div>
                  </>
                )}
                {comparisons.length > 0 && (
                  <>
                    <div className="algorithm-controls">
                      <Field label="Comparison objective">
                        <select
                          value={objective}
                          onChange={(e) => setObjective(e.target.value)}
                        >
                          {[
                            "average_waiting",
                            "average_turnaround",
                            "average_response",
                            "utilization",
                            "starvation_count",
                          ].map((o) => (
                            <option value={o} key={o}>
                              {label(o)}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Badge tone="cyan">
                        Best for this objective:{" "}
                        {
                          [...comparisons].sort((a, b) =>
                            objective === "utilization"
                              ? b[objective] - a[objective]
                              : a[objective] - b[objective],
                          )[0]?.name
                        }
                      </Badge>
                    </div>
                    <h3>Policy comparison · {label(objective)}</h3>
                    <ResponsiveContainer width="100%" height={240}>
                      <BarChart data={comparisons}>
                        <CartesianGrid stroke="#22303d" vertical={false} />
                        <XAxis dataKey="name" stroke="#8ca0b3" fontSize={11} />
                        <YAxis stroke="#8ca0b3" />
                        <Tooltip
                          contentStyle={{
                            background: "#101e2a",
                            border: "1px solid #304151",
                          }}
                        />
                        <Bar
                          dataKey={objective}
                          fill="#4bd5df"
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                    <p className="subtle">
                      Minimum waiting time is one objective; severity response,
                      fairness and starvation also matter in disaster planning.
                    </p>
                  </>
                )}
              </>
            ) : (
              <JsonRun
                key={lab}
                initial={
                  lab === "Banker safety"
                    ? {
                        operation: "banker",
                        available: [3, 3, 2],
                        maximum: [
                          [7, 5, 3],
                          [3, 2, 2],
                          [9, 0, 2],
                          [2, 2, 2],
                          [4, 3, 3],
                        ],
                        allocation: [
                          [0, 1, 0],
                          [2, 0, 0],
                          [3, 0, 2],
                          [2, 1, 1],
                          [0, 0, 2],
                        ],
                      }
                    : lab === "Deadlock"
                      ? {
                          operation: "deadlock",
                          graph: { T1: ["T2"], T2: ["T3"], T3: ["T1"] },
                          recover: true,
                        }
                      : lab === "Memory allocation"
                        ? {
                            operation: "allocate",
                            algorithm: "BEST_FIT",
                            capacities: [100, 500, 200, 300, 600],
                            demands: [212, 417, 112, 426],
                          }
                        : lab === "Disk scheduling"
                          ? {
                              operation: "disk",
                              algorithm: "SCAN",
                              requests: [98, 183, 37, 122, 14, 124, 65, 67],
                              head: 53,
                              max_cylinder: 199,
                              direction: "up",
                            }
                          : {
                              operation: "concurrency",
                              workers: 4,
                              jobs: 100,
                              resources: 3,
                            }
                }
                onRun={async (v) => {
                  const r = await api("/algorithms/run", v);
                  setResult(r);
                  return r;
                }}
              />
            )}
          </div>
          {result && lab !== "Scheduling" && (
            <LabVisuals lab={lab} result={result} />
          )}
        </>
      )}
      {page === "Simulation" && (
        <>
          <div className="stat-row">
            <Stat
              label="SIMULATION STATUS"
              value={label(data.simulation?.status || "stopped")}
              detail="Backend authoritative clock"
              icon={<Activity />}
            />
            <Stat
              label="ELAPSED SIMULATED TIME"
              value={`${Number(data.simulation?.clock || 0).toFixed(0)} s`}
              detail={`${data.simulation?.speed || 1}× playback speed`}
              icon={<Play />}
            />
            <Stat
              label="COMPLETED INCIDENTS"
              value={
                incidents.filter((i: any) => i.status === "COMPLETED").length
              }
              detail="Only committed assignments progress"
              icon={<Check />}
            />
          </div>
          <div className="panel">
            <PanelTitle
              title="Simulation controls"
              meta="HUMAN-APPROVED DISPATCH"
            />
            <div className="simulation-controls">
              {[
                ["start", Play],
                ["pause", Pause],
                ["resume", Play],
                ["stop", Square],
                ["step", StepForward],
                ["reset", RefreshCw],
              ].map(([a, Icon]: any) => (
                <button
                  key={a}
                  onClick={() => call("/simulation/control", { action: a })}
                >
                  <Icon size={16} />
                  {label(a)}
                </button>
              ))}
              <select
                aria-label="Simulation speed"
                value={data.simulation?.speed || 1}
                onChange={(e) =>
                  call("/simulation/control", {
                    action: "speed",
                    speed: Number(e.target.value),
                  })
                }
              >
                {[0.5, 1, 2, 5, 10].map((n) => (
                  <option key={n} value={n}>
                    {n}× speed
                  </option>
                ))}
              </select>
              <button className="primary" onClick={() => setModal("scenario")}>
                <Zap size={15} /> Generate scenario
              </button>
            </div>
            <p className="subtle">
              Simulation advances assigned teams through travel, on-site service
              and completion. Pausing freezes the server clock. No
              recommendation commits without an operator. Continuous mode keeps
              running until you pause or stop it.
            </p>
            <form
              className="algorithm-controls"
              key={`${data.simulation?.auto_stop}-${data.simulation?.duration}`}
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                await call("/simulation/control", {
                  action: "configure",
                  auto_stop: f.get("run_mode") === "timed",
                  duration: Number(f.get("end_minutes")) * 60,
                });
              }}
            >
              <Field label="Run mode">
                <select
                  name="run_mode"
                  defaultValue={
                    data.simulation?.auto_stop ? "timed" : "continuous"
                  }
                >
                  <option value="continuous">Continuous — manual stop</option>
                  <option value="timed">Timed — automatic stop</option>
                </select>
              </Field>
              <Field label="Timed end (elapsed minutes)">
                <input
                  name="end_minutes"
                  type="number"
                  min="1"
                  max="1440"
                  step="1"
                  required
                  defaultValue={Math.min(
                    1440,
                    Math.max(
                      Math.ceil((data.simulation?.duration || 3600) / 60),
                      Math.floor((data.simulation?.clock || 0) / 60) + 1,
                    ),
                  )}
                />
              </Field>
              <Submit busy={busy}>Save run mode</Submit>
              <Badge tone="cyan">
                {data.simulation?.auto_stop ? "Timed run" : "Continuous run"}
              </Badge>
            </form>
            <p className="subtle">
              The end time applies only to Timed mode. Switching modes preserves
              the elapsed clock, incidents and assignments.
            </p>
          </div>
          <div className="panel">
            <PanelTitle title="Saved scenarios" meta="REPRODUCIBLE SEEDS" />
            <button
              onClick={async () => {
                const r = await call("/scenarios");
                if (r) setResult(r);
              }}
            >
              Load saved scenarios
            </button>
            {Array.isArray(result) &&
              result.map((s: any) => (
                <div className="planner-item" key={s.id}>
                  <div>
                    <h3>{s.name}</h3>
                    <p>
                      {s.id} · Seed {s.seed}
                    </p>
                  </div>
                  <button
                    onClick={() => call(`/scenarios/${s.id}/activate`, {})}
                  >
                    Activate
                  </button>
                </div>
              ))}
          </div>
          <div className="panel">
            <PanelTitle
              title="Recent operations"
              meta="PERSISTED EVENT HISTORY"
            />
            {(data.audit || []).slice(0, 15).map((a: any) => (
              <div className="audit-row" key={a.id}>
                <time>{time(a.created_at)}</time>
                <b>{label(a.action)}</b>
                <span>{a.entity_id || a.details}</span>
              </div>
            ))}
          </div>
        </>
      )}
      {page === "Analytics" && (
        <>
          <div className="stat-row">
            <Stat
              label="TOTAL INCIDENTS"
              value={incidents.length}
              detail={`${incidents.filter((i: any) => i.status === "COMPLETED").length} completed`}
            />
            <Stat
              label="UNSERVED DEMAND"
              value={
                incidents.filter(
                  (i: any) =>
                    !i.assigned_team &&
                    !["COMPLETED", "CANCELLED"].includes(i.status),
                ).length
              }
              detail="Active incidents without a team"
            />
            <Stat
              label="SHELTER OCCUPANCY"
              value={`${Math.round(
                (shelters.reduce((n: number, s: any) => n + s.occupancy, 0) /
                  Math.max(
                    1,
                    shelters.reduce((n: number, s: any) => n + s.capacity, 0),
                  )) *
                  100,
              )}%`}
              detail="Occupied / total capacity"
            />
          </div>
          <div className="chart-grid">
            <div className="panel">
              <PanelTitle
                title="Incidents by severity"
                meta="ACTIVE SCENARIO"
              />
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={severityData}>
                  <CartesianGrid stroke="#24313d" vertical={false} />
                  <XAxis dataKey="name" stroke="#879aab" fontSize={11} />
                  <YAxis stroke="#879aab" />
                  <Tooltip contentStyle={{ background: "#101e2a" }} />
                  <Bar dataKey="value" radius={[5, 5, 0, 0]}>
                    {severityData.map((s, i) => (
                      <Cell
                        key={s.name}
                        fill={[COLORS[1], COLORS[2], COLORS[0], COLORS[4]][i]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="panel">
              <PanelTitle
                title="Incident lifecycle distribution"
                meta="DATABASE RECORDS"
              />
              <ResponsiveContainer width="100%" height={225}>
                <PieChart>
                  <Pie
                    data={statusData}
                    dataKey="value"
                    innerRadius={60}
                    outerRadius={86}
                    paddingAngle={3}
                  >
                    {statusData.map((s, i) => (
                      <Cell key={s.name} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ background: "#101e2a" }} />
                </PieChart>
              </ResponsiveContainer>
              <div className="chart-legend">
                {statusData.map((s, i) => (
                  <span key={s.name}>
                    <i style={{ background: COLORS[i % COLORS.length] }} />
                    {s.name} {s.value}
                  </span>
                ))}
              </div>
            </div>
            <div className="panel">
              <PanelTitle
                title="Resource availability"
                meta="UNALLOCATED UNITS"
              />
              <ResponsiveContainer width="100%" height={250}>
                <BarChart
                  data={resources.map((r: any) => ({
                    name: label(r.category),
                    available: r.available,
                    reserved: r.total - r.available,
                  }))}
                >
                  <CartesianGrid stroke="#24313d" vertical={false} />
                  <XAxis dataKey="name" stroke="#879aab" fontSize={10} />
                  <YAxis stroke="#879aab" />
                  <Tooltip contentStyle={{ background: "#101e2a" }} />
                  <Bar dataKey="available" stackId="a" fill={COLORS[0]} />
                  <Bar dataKey="reserved" stackId="a" fill={COLORS[2]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="panel">
              <PanelTitle title="Shelter capacity" meta="PEOPLE" />
              <ResponsiveContainer width="100%" height={250}>
                <BarChart
                  data={shelters.map((s: any) => ({
                    name: s.name,
                    occupied: s.occupancy,
                    free: s.capacity - s.occupancy,
                  }))}
                >
                  <CartesianGrid stroke="#24313d" vertical={false} />
                  <XAxis dataKey="name" stroke="#879aab" fontSize={10} />
                  <YAxis stroke="#879aab" />
                  <Tooltip contentStyle={{ background: "#101e2a" }} />
                  <Bar dataKey="occupied" stackId="a" fill={COLORS[3]} />
                  <Bar dataKey="free" stackId="a" fill={COLORS[4]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="panel">
            <PanelTitle
              title="What-if scenario comparison"
              meta="BASELINE PRESERVED"
            />
            <form
              className="algorithm-controls"
              onSubmit={async (e) => {
                e.preventDefault();
                let f = new FormData(e.currentTarget);
                const r = await call("/what-if", {
                  extra_teams: Number(f.get("teams")),
                  incident_multiplier: Number(f.get("incidents")),
                  supply_multiplier: Number(f.get("supplies")),
                  shelter_capacity_delta: Number(f.get("shelters")),
                  algorithm: f.get("algorithm"),
                });
                if (r) setWhatIf(r);
              }}
            >
              <Field label="Additional teams">
                <input
                  name="teams"
                  type="number"
                  min="-10"
                  max="100"
                  defaultValue="3"
                />
              </Field>
              <Field label="Incident multiplier">
                <input
                  name="incidents"
                  type="number"
                  min=".1"
                  max="5"
                  step=".1"
                  defaultValue="1.5"
                />
              </Field>
              <Field label="Supply multiplier">
                <input
                  name="supplies"
                  type="number"
                  min="0"
                  max="5"
                  step=".1"
                  defaultValue="1"
                />
              </Field>
              <Field label="Shelter places added">
                <input
                  name="shelters"
                  type="number"
                  min="0"
                  max="10000"
                  defaultValue="100"
                />
              </Field>
              <Field label="Policy">
                <select name="algorithm">
                  {["FCFS", "SJF", "PRIORITY", "RR", "SRTF"].map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              </Field>
              <Submit busy={busy}>Compare scenario</Submit>
            </form>
            {whatIf && (
              <pre className="result-json" tabIndex={0} role="region" aria-label="JSON result">
                {JSON.stringify(whatIf, null, 2)}
              </pre>
            )}
            <p className="subtle">
              Comparisons run independently. Simulated response estimates differ
              from measured software execution time.
            </p>
          </div>
        </>
      )}
      {page === "Reports" && (
        <>
          <div className="panel report-intro">
            <div className="report-icon">
              <Download size={30} />
            </div>
            <div>
              <h3>Export the operational record</h3>
              <p className="subtle">
                Download actual incidents, allocations, routes, shelter
                occupancy and algorithm results from the active scenario. Every
                report identifies its synthetic source and generation time.
              </p>
            </div>
          </div>
          <div className="resource-cards">
            {[
              [
                "pdf",
                "PDF briefing",
                "A printable incident and operations summary.",
              ],
              [
                "csv",
                "Incident dataset",
                "Structured incident records for spreadsheet analysis.",
              ],
              [
                "json",
                "Full scenario export",
                "Machine-readable scenario state and recorded decisions.",
              ],
            ].map(([format, title, desc]) => (
              <div className="panel report-card" key={format}>
                <Badge tone="cyan">{format.toUpperCase()}</Badge>
                <h3>{title}</h3>
                <p className="subtle">{desc}</p>
                <a
                  className="button primary"
                  href={"/api/reports/" + format}
                  download
                >
                  <Download size={15} /> Download {format.toUpperCase()}
                </a>
              </div>
            ))}
          </div>
          <div className="panel">
            <PanelTitle title="Export assumptions" meta="EDUCATIONAL USE" />
            <p className="subtle">
              Incident data, road geography and resource levels are synthetic.
              Dispatch scores use configurable educational weights. Routing
              estimates use local graph traversal costs. Algorithm timings and
              schedule durations use distinct units, reported by the C++ engine.
            </p>
          </div>
        </>
      )}
      {page === "Audit Logs" && (
        <>
          <div className="section-toolbar">
            <input
              aria-label="Search audit log"
              placeholder="Filter by action or entity…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Badge>{data.audit?.length || 0} recent entries</Badge>
          </div>
          <div className="panel table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {(data.audit || [])
                  .filter((a: any) =>
                    JSON.stringify(a)
                      .toLowerCase()
                      .includes(search.toLowerCase()),
                  )
                  .map((a: any) => (
                    <tr key={a.id}>
                      <td>{new Date(a.created_at).toLocaleString()}</td>
                      <td>
                        {a.username ||
                          a.user ||
                          a.user_id ||
                          a.actor ||
                          "System"}
                      </td>
                      <td>
                        <Badge tone="cyan">{label(a.action)}</Badge>
                      </td>
                      <td className="mono">
                        {a.entity_id || a.entity || a.entity_type}
                      </td>
                      <td className="audit-detail">
                        {typeof a.details === "object"
                          ? JSON.stringify(a.details)
                          : a.details}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {page === "Administration" && (
        <>
          <div className="planner-layout">
            <div className="panel">
              <PanelTitle
                title="Priority scoring weights"
                meta="ADMINISTRATOR ONLY"
              />
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  let f = new FormData(e.currentTarget),
                    body: any = {};
                  for (const k of [
                    "severity_weight",
                    "waiting_weight",
                    "population_weight",
                    "travel_weight",
                  ])
                    body[k] = Number(f.get(k));
                  await call("/settings", body, "PATCH");
                }}
              >
                {[
                  "severity_weight",
                  "waiting_weight",
                  "population_weight",
                  "travel_weight",
                ].map((k) => (
                  <Field key={k} label={label(k)}>
                    <input
                      name={k}
                      type="number"
                      min="0"
                      max="100"
                      step=".1"
                      defaultValue={data.settings?.[k] ?? 1}
                    />
                  </Field>
                ))}
                <p className="subtle">
                  Weights are configurable educational inputs, not medically
                  validated rules.
                </p>
                <Submit busy={busy}>Save weights</Submit>
              </form>
            </div>
            <div className="panel">
              <PanelTitle
                title="Local user access"
                meta="PASSWORDS ARE HASHED"
              />
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  let r = await call("/users", {
                    username: f.get("username"),
                    password: f.get("password"),
                    role: f.get("role"),
                  });
                  if (r) setResult(r);
                }}
              >
                <Field label="Username">
                  <input
                    name="username"
                    required
                    minLength={3}
                    autoComplete="off"
                  />
                </Field>
                <Field label="Password">
                  <input
                    type="password"
                    name="password"
                    required
                    minLength={12}
                    autoComplete="new-password"
                  />
                </Field>
                <Field label="Role">
                  <select name="role">
                    {["admin", "dispatcher", "resource_manager", "analyst"].map(
                      (r) => (
                        <option key={r}>{r}</option>
                      ),
                    )}
                  </select>
                </Field>
                <Submit busy={busy}>Create user</Submit>
              </form>
              <button
                className="text-button"
                onClick={async () => {
                  let r = await call("/users");
                  if (r) setResult(r);
                }}
              >
                View local users
              </button>
              {Array.isArray(result) &&
                result.map((u: any) => (
                  <div className="audit-row" key={u.id}>
                    <b>{u.username}</b>
                    <Badge>{label(u.role)}</Badge>
                    <button
                      onClick={() => {
                        setResult(u);
                        setDialog("user");
                      }}
                    >
                      Edit user
                    </button>
                  </div>
                ))}
            </div>
          </div>
          <div className="panel">
            <PanelTitle
              title="Scenario administration"
              meta="NO CLOUD DEPENDENCIES"
            />
            <p className="subtle">
              Create isolated synthetic scenarios or activate a previously saved
              scenario from Simulation Control. Existing scenario records are
              retained.
            </p>
            <button className="primary" onClick={() => setModal("scenario")}>
              <Zap size={15} /> Generate new scenario
            </button>
            <button onClick={() => setPage("Simulation")}>
              Manage saved scenarios
            </button>
          </div>
        </>
      )}
      {dialog && (
        <Modal
          title={
            dialog === "import"
              ? "Import synthetic incidents"
              : dialog === "resource"
                ? "Add resource"
                : dialog === "team"
                  ? "Add response team"
                  : dialog === "stock"
                    ? "Adjust inventory"
                    : dialog === "capacity"
                      ? "Update shelter capacity"
                      : dialog === "warehouse"
                        ? "Warehouse storage"
                        : dialog === "user"
                          ? "Edit local user"
                          : "Allocate shelter places"
          }
          onClose={() => setDialog("")}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              let f = new FormData(e.currentTarget),
                r: any;
              if (dialog === "import") {
                try {
                  r = await call("/import", JSON.parse(String(f.get("json"))));
                } catch (e: any) {
                  setError(e.message);
                }
              } else if (dialog === "resource")
                r = await call("/resources", {
                  name: f.get("name"),
                  category: f.get("category"),
                  total: Number(f.get("total")),
                });
              else if (dialog === "team")
                r = await call("/teams", {
                  name: f.get("name"),
                  capabilities: [f.get("capability")],
                  node_id: nodes[0]?.id,
                });
              else if (dialog === "stock")
                r = await call(
                  "/resources/" + result.id,
                  { total: Number(f.get("total")) },
                  "PATCH",
                );
              else if (dialog === "capacity")
                r = await call(
                  "/shelters/" + result.id,
                  {
                    capacity: Number(f.get("capacity")),
                    status: f.get("status"),
                  },
                  "PATCH",
                );
              else if (dialog === "warehouse")
                r = await call("/warehouses/" + result.id + "/storage", {
                  action: f.get("action"),
                  quantity: Number(f.get("quantity")),
                  label: f.get("label"),
                });
              else if (dialog === "user")
                r = await call(
                  "/users/" + result.id,
                  { username: f.get("username"), role: f.get("role") },
                  "PATCH",
                );
              else
                r = await call("/shelters/" + result.id + "/allocate", {
                  group_id: f.get("group_id"),
                  people: Number(f.get("people")),
                  accessible: f.get("accessible") === "on",
                  facilities: [],
                });
              if (r) setDialog("");
            }}
          >
            {dialog === "import" ? (
              <Field label={'JSON: {"incidents": [...]}'}>
                <textarea
                  className="code-input"
                  name="json"
                  required
                  defaultValue={
                    '{"incidents":[{"type":"Medical assistance","description":"Synthetic import","location":"Bay Street","node_id":"' +
                    (nodes[0]?.id || "N0") +
                    '","severity":"MEDIUM","affected":1}]}'
                  }
                />
              </Field>
            ) : dialog === "resource" ? (
              <>
                <Field label="Resource name">
                  <input name="name" required />
                </Field>
                <Field label="Category">
                  <input
                    name="category"
                    required
                    placeholder="medical_supplies"
                  />
                </Field>
                <Field label="Total units">
                  <input name="total" type="number" min="0" required />
                </Field>
              </>
            ) : dialog === "team" ? (
              <>
                <Field label="Team name">
                  <input name="name" required />
                </Field>
                <Field label="Capability">
                  <select name="capability">
                    {["medical", "rescue", "fire"].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </Field>
              </>
            ) : dialog === "stock" ? (
              <>
                <p className="subtle">
                  {result.name}. Reducing stock below active allocations is
                  rejected.
                </p>
                <Field label="Total inventory">
                  <input
                    type="number"
                    name="total"
                    required
                    min="0"
                    defaultValue={result.total}
                  />
                </Field>
              </>
            ) : dialog === "capacity" ? (
              <>
                <Field label="Capacity">
                  <input
                    name="capacity"
                    type="number"
                    min={result.occupancy}
                    required
                    defaultValue={result.capacity}
                  />
                </Field>
                <Field label="Operational status">
                  <select name="status" defaultValue={result.status}>
                    <option value="OPEN">Operational</option>
                    <option value="CLOSED">Closed</option>
                  </select>
                </Field>
              </>
            ) : dialog === "warehouse" ? (
              <>
                <p className="subtle">
                  {result.name} · {result.used} used of {result.capacity}{" "}
                  storage units. Storage volume is independent of dispatch
                  stock.
                </p>
                <Field label="Storage action">
                  <select name="action">
                    <option value="store">Store goods</option>
                    <option value="release">Release goods</option>
                  </select>
                </Field>
                <Field label="Quantity">
                  <input name="quantity" type="number" required min="1" />
                </Field>
                <Field label="Description">
                  <input
                    name="label"
                    required
                    placeholder="Synthetic relief supplies"
                  />
                </Field>
              </>
            ) : dialog === "user" ? (
              <>
                <Field label="Username">
                  <input
                    name="username"
                    required
                    minLength={3}
                    defaultValue={result.username}
                  />
                </Field>
                <Field label="Role">
                  <select name="role" defaultValue={result.role}>
                    {["admin", "dispatcher", "resource_manager", "analyst"].map(
                      (r) => (
                        <option key={r}>{r}</option>
                      ),
                    )}
                  </select>
                </Field>
                <p className="subtle">
                  Backend permissions prevent removing your own administrator
                  access.
                </p>
              </>
            ) : (
              <>
                <p className="subtle">
                  {result.name} · {result.capacity - result.occupancy} places
                  available
                </p>
                <Field label="Group identifier">
                  <input
                    name="group_id"
                    required
                    placeholder="Family / group ID"
                  />
                </Field>
                <Field label="People">
                  <input name="people" type="number" min="1" required />
                </Field>
                <label className="checkbox-field">
                  <input name="accessible" type="checkbox" /> Requires
                  wheelchair accessibility
                </label>
              </>
            )}
            {error && <p className="error">{error}</p>}
            <Submit busy={busy}>
              {dialog === "import" ? "Validate & import" : "Save"}
            </Submit>
          </form>
        </Modal>
      )}
    </section>
  );
}
function PanelTitle({ title, meta }: any) {
  return (
    <div className="panel-title">
      <h3>{title}</h3>
      <span>{meta}</span>
    </div>
  );
}
function Stat({ label: caption, value, detail, icon }: any) {
  return (
    <div className="panel stat-card">
      <div>
        <span>{caption}</span>
        {icon}
      </div>
      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}
