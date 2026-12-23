import type { RecordData } from "./lib";
import { useState, useEffect, useRef, lazy, Suspense } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  Shield,
  Radio,
  Search,
  Plus,
  RefreshCw,
  Bell,
  ChevronDown,
  SlidersHorizontal,
  MapPinned,
  LayoutDashboard,
  ClipboardList,
  GitBranch,
  Truck,
  House,
  Route,
  FlaskConical,
  Play,
  BarChart3,
  FileText,
  History,
  Settings,
  LogOut,
  ChevronRight,
  CheckCircle2,
  Clock,
  Users,
  AlertTriangle,
  Zap,
  Pause,
  StepForward,
  X,
  Check,
  HeartPulse,
  Flame,
} from "lucide-react";
import OperationsMap from "./Map";
const Workspace = lazy(() => import("./Workspace"));
import { api, Badge, Modal, Field, Submit, Empty, label, time } from "./lib";
import { getTriageAction } from "./triage";
import { formatSimulationClock } from "./simulation";
const nav = [
  ["Command Center", LayoutDashboard],
  ["Incidents", ClipboardList],
  ["Dispatch Planner", GitBranch],
  ["Resources", Truck],
  ["Shelters", House],
  ["Route Planning", Route],
  ["OS Algorithm Lab", FlaskConical],
  ["Simulation", Play],
  ["Analytics", BarChart3],
  ["Reports", FileText],
  ["Audit Logs", History],
  ["Administration", Settings],
] as const;
const severityTone = (s: string) =>
  s === "CRITICAL"
    ? "red"
    : s === "HIGH"
      ? "amber"
      : s === "MEDIUM"
        ? "cyan"
        : "muted";
export default function App() {
  const client = useQueryClient(),
    [authError, setAuthError] = useState(""),
    [logging, setLogging] = useState(false),
    [username, setUsername] = useState("admin"),
    [password, setPassword] = useState("ResQ-Demo-2026!"),
    [selectedId, setSelectedId] = useState(""),
    [tab, setTab] = useState("Overview"),
    [filter, setFilter] = useState({
      search: "",
      mode: "all",
      severity: "all",
      status: "all",
      type: "all",
      operator: "all",
      sort: "priority",
    }),
    [modal, setModal] = useState(""),
    [message, setMessage] = useState<any>(null),
    [busy, setBusy] = useState(false),
    [recommendation, setRecommendation] = useState<any>(null),
    [route, setRoute] = useState<any>(null),
    [connected, setConnected] = useState(false),
    [notifications, setNotifications] = useState(false),
    [account, setAccount] = useState(false),
    [newIncident, setNewIncident] = useState<any>({
      type: "Medical assistance",
      description: "",
      location: "Bay Street",
      severity: "HIGH",
      title: "Medical assistance",
      affected: 1,
      service_duration: 12,
      capabilities: ["medical"],
      required_resources: { medical_supplies: 2 },
      node_id: "N22",
    }),
    [scenario, setScenario] = useState({
      template: "flood",
      count: 50,
      seed: 42,
      teams: 12,
      road_blockage: 0.08,
    });
  const [params, setParams] = useSearchParams();
  const page = nav.some(([name]) => name === params.get("view"))
    ? params.get("view")!
    : "Command Center";
  const setPage = (name: string) =>
    setParams(name === "Command Center" ? {} : { view: name });
  const state = useQuery({
    queryKey: ["state"],
    queryFn: () => api("/state"),
    refetchInterval: connected ? false : 5000,
    retry: false,
  });
  const data: RecordData =
      (state.error as any)?.status === 401 ? {} : state.data || {},
    user = data.user;
  const refresh = () => client.invalidateQueries({ queryKey: ["state"] });
  useEffect(() => {
    if (!user) return;
    let ws: WebSocket;
    let retry: any;
    let disposed = false;
    const connect = () => {
      if (disposed) return;
      ws = new WebSocket(
        `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`,
      );
      ws.onopen = () => setConnected(true);
      ws.onmessage = () => refresh();
      ws.onclose = (event) => {
        setConnected(false);
        if (disposed) return;
        if (event.code === 4401) {
          refresh();
          return;
        }
        retry = setTimeout(connect, 4000);
      };
    };
    connect();
    return () => {
      disposed = true;
      clearTimeout(retry);
      ws?.close();
    };
  }, [user?.id]);
  useEffect(() => {
    if (message) {
      const id = setTimeout(() => setMessage(null), 6500);
      return () => clearTimeout(id);
    }
  }, [message]);
  const act = async (path: string, body?: any, method?: string) => {
    setBusy(true);
    try {
      const result = await api(path, body, method);
      await refresh();
      return result;
    } catch (e: any) {
      setMessage({ error: true, text: e.message });
      throw e;
    } finally {
      setBusy(false);
    }
  };
  const run = async (path: string, body: any = {}, method?: string) => {
    try {
      return await act(path, body, method);
    } catch {
      return null;
    }
  };
  const choose = (i: any) => {
    setSelectedId(i.id);
    setRecommendation(null);
    setRoute(null);
    setTab("Overview");
  };
  const incidents: any[] = data.incidents || [];
  const arrived = incidents.filter(
    (i) => Number(i.arrival_time || 0) <= Number(data.simulation?.clock || 0),
  );
  const selected =
    incidents.find((i) => i.id === selectedId) ||
    [...arrived]
      .filter((i) => !["COMPLETED", "CANCELLED"].includes(i.status))
      .sort((a, b) => b.priority_score - a.priority_score)[0] ||
    arrived[0] ||
    incidents[0];
  const selectedRef = useRef<string | undefined>(selected?.id);
  selectedRef.current = selected?.id;
  const activeRoute =
    route && route.incidentId === selected?.id && route.scenarioId === data.scenario?.id
      ? route.value
      : null;
  const canUpdateIncidents = ["admin", "dispatcher"].includes(user?.role);
  const triageAction = getTriageAction(
    selected?.status,
    !!selected?.assigned_team,
    canUpdateIncidents,
  );
  const filtered = arrived
    .filter(
      (i) =>
        (!filter.search ||
          `${i.id} ${i.type} ${i.description} ${i.location}`
            .toLowerCase()
            .includes(filter.search.toLowerCase())) &&
        (filter.mode === "all" || i.mode === filter.mode) &&
        (filter.severity === "all" || i.severity === filter.severity) &&
        (filter.status === "all" || i.status === filter.status) &&
        (filter.type === "all" || i.type === filter.type) &&
        (filter.operator === "all" ||
          (filter.operator === "assigned"
            ? !!i.assigned_operator
            : !i.assigned_operator)),
    )
    .sort((a, b) =>
      filter.sort === "time"
        ? String(b.created_at).localeCompare(a.created_at)
        : filter.sort === "status"
          ? a.status.localeCompare(b.status)
          : filter.sort === "distance"
            ? Math.hypot(a.x - 500, a.y - 500) -
              Math.hypot(b.x - 500, b.y - 500)
            : b.priority_score - a.priority_score,
    );
  const active = arrived.filter(
      (i) => !["COMPLETED", "CANCELLED"].includes(i.status),
    ),
    critical = active.filter((i) => i.severity === "CRITICAL").length,
    available = (data.teams || []).filter((t: any) => t.available).length,
    utilization = data.teams?.length
      ? Math.round((1 - available / data.teams.length) * 100)
      : 0;
  const transition = async (status: string, releaseAssignment = false) => {
    const incidentId = selected.id;
    setSelectedId(incidentId);
    const result = await run(`/incidents/${incidentId}/transition`, {
      status,
      ...(releaseAssignment ? { release_assignment: true } : {}),
    });
    if (result) {
      setRecommendation(null);
      setRoute(null);
      setMessage({ text: `Incident ${label(status)}` });
    }
    return result;
  };
  const requestTransition = (status: string) => {
    if (
      status === "VALIDATING" &&
      selected.status === "ESCALATED" &&
      selected.assigned_team
    ) {
      setSelectedId(selected.id);
      setModal("restart-validation");
    } else {
      transition(status);
    }
  };
  const recommend = async () => {
    const incidentId = selected.id;
    let r = await run(`/incidents/${selected.id}/recommend`);
    if (r && selectedRef.current === incidentId) {
      setRecommendation(r);
      setRoute({ incidentId, scenarioId: data.scenario.id, value: r.route });
      setTab("Dispatch");
    }
  };
  const simulate = async (action: string, speed?: number) => {
    await run("/simulation/control", { action, ...(speed ? { speed } : {}) });
  };
  if (!user)
    return (
      <div className="login-screen">
        <div className="login-grid" />
        <div className="login-brand">
          <Shield size={36} />
          <span>
            ResQ<span className="accent">Dispatch</span>
          </span>
        </div>
        <form
          className="login-card"
          onSubmit={async (e) => {
            e.preventDefault();
            setLogging(true);
            setAuthError("");
            try {
              await api("/auth/login", { username, password });
              // An anonymous request may have started before the new session cookie.
              await client.cancelQueries({ queryKey: ["state"], exact: true });
              await client.invalidateQueries(
                { queryKey: ["state"], exact: true },
                { throwOnError: true },
              );
            } catch (e: any) {
              setAuthError(e.message);
            } finally {
              setLogging(false);
            }
          }}
        >
          <div className="eyebrow">LOCAL OPERATIONS PLATFORM</div>
          <h1>
            Every second.
            <br />
            <span className="accent">A coordinated response.</span>
          </h1>
          <p>Sign in to your emergency command center.</p>
          <Field label="Username">
            <input
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </Field>
          <Field label="Password">
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </Field>
          {authError && <p className="error">{authError}</p>}
          <Submit busy={logging}>
            Sign in to command center <ChevronRight size={16} />
          </Submit>
          <div className="demo-note">
            <Shield size={15} />
            <span>
              Synthetic training environment
              <br />
              Demo: admin / ResQ-Demo-2026!
            </span>
          </div>
          {state.isPending && (
            <p className="subtle">Connecting to local backend…</p>
          )}
          {state.error && !String(state.error).includes("Sign in required") && (
            <p className="subtle">
              Backend: {state.error.message}. Start the local server to
              continue.
            </p>
          )}
        </form>
        <div className="login-footer">
          INTELLIGENT DISASTER RELIEF PLANNING{" "}
          <span>LOCAL · OPEN SOURCE · SYNTHETIC</span>
        </div>
      </div>
    );
  return (
    <div className="app-shell">
      <aside className="nav-rail">
        <button
          className="brand-symbol"
          onClick={() => setPage("Command Center")}
          aria-label="ResQ command center"
        >
          <Shield size={24} />
          <i />
        </button>
        <nav>
          {nav.map(([n, Icon]) => (
            <button
              key={n}
              className={page === n ? "selected" : ""}
              title={n}
              aria-label={n}
              onClick={() => setPage(n)}
            >
              <Icon size={19} />
              <span>{n}</span>
            </button>
          ))}
        </nav>
        <div className="rail-bottom">
          <span className="live-dot" />
          <span className="rail-version">v1.0</span>
        </div>
      </aside>
      <main className="application">
        <header className="app-header">
          <div className="app-title">
            <div className="eyebrow">
              RESQ<span>DISPATCH</span>
              <Badge tone="cyan">COMMAND</Badge>
            </div>
            <h1>Emergency Command Center</h1>
            <div className="scenario-name">
              <span className="live-dot" />
              {data.scenario?.name || "Toronto · Regional operations"}
              <ChevronDown size={11} />
            </div>
          </div>
          <div className="header-metrics">
            <Metric
              value={active.length}
              label="ACTIVE INCIDENTS"
              icon={<Radio size={15} />}
              tone="cyan"
            />
            <Metric
              value={critical}
              label="CRITICAL"
              icon={<AlertTriangle size={15} />}
              tone="red"
            />
            <Metric
              value={`${available}/${data.teams?.length || 0}`}
              label="TEAMS AVAILABLE"
              icon={<Users size={15} />}
              tone="green"
            />
            <div className="load-metric">
              <div>
                <span>RESOURCE UTILIZATION</span>
                <b>{utilization}%</b>
              </div>
              <div className="progress">
                <i style={{ width: utilization + "%" }} />
              </div>
              <small>
                {available} teams ready · {data.resources?.length || 0} supply
                categories
              </small>
            </div>
          </div>
          <div className="header-actions">
            <Badge tone={connected ? "green" : "amber"}>
              <i className="status-dot" />
              {connected ? "Live connection" : "Reconnecting"}
            </Badge>
            <button
              className="icon-btn"
              title="Refresh data"
              aria-label="Refresh data"
              onClick={() => refresh()}
            >
              <RefreshCw size={17} className={state.isFetching ? "spin" : ""} />
            </button>
            <button
              className="icon-btn notification-button"
              title="Notifications"
              aria-label="Notifications"
              onClick={() => setNotifications(!notifications)}
            >
              <Bell size={18} />
              {(data.notifications || []).some(
                (n: any) => !n.read && !n.dismissed,
              ) && <i />}
            </button>
            <button
              className="avatar"
              title={`${user.username} · ${user.role}`}
              onClick={() => setAccount(!account)}
            >
              {user.username.slice(0, 2).toUpperCase()}
            </button>
            {account && (
              <div className="account-menu">
                <b>{user.username}</b>
                <small>{label(user.role)}</small>
                <button
                  onClick={() => {
                    setAccount(false);
                    setModal("password");
                  }}
                >
                  <Shield size={14} /> Change password
                </button>
                <button
                  onClick={async () => {
                    await api("/auth/logout", {});
                    client.removeQueries();
                    setAccount(false);
                    refresh();
                  }}
                >
                  <LogOut size={14} /> Sign out
                </button>
              </div>
            )}
          </div>
        </header>
        <div className="operations-toolbar">
          <div className="mode-switch">
            {[
              ["all", "All modes"],
              ["normal", "Normal"],
              ["disaster", "Disaster"],
              ["event", "Mass event"],
            ].map(([k, n]) => (
              <button
                className={filter.mode === k ? "active" : ""}
                key={k}
                onClick={() => {
                  setFilter({ ...filter, mode: k });
                  setPage("Command Center");
                }}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="toolbar-divider" />
          <button
            className="toolbar-btn"
            onClick={() => {
              setScenario({ ...scenario, template: "flood" });
              setModal("scenario");
            }}
          >
            <Zap size={14} />
            <span>Disaster simulation</span>
          </button>
          <button
            className="toolbar-btn"
            onClick={() => {
              setScenario({ ...scenario, template: "event" });
              setModal("scenario");
            }}
          >
            <Users size={14} />
            <span>Mass event</span>
          </button>
          <div className="toolbar-spacer" />
          <Badge tone="muted">SYNTHETIC DATA</Badge>
          <div className="simulation-mini">
            <button
              title={
                data.simulation?.status === "running"
                  ? "Pause simulation"
                  : "Start simulation"
              }
              aria-label="Play or pause simulation"
              onClick={() =>
                simulate(
                  data.simulation?.status === "running"
                    ? "pause"
                    : data.simulation?.status === "paused"
                      ? "resume"
                      : "start",
                )
              }
            >
              {data.simulation?.status === "running" ? (
                <Pause size={14} />
              ) : (
                <Play size={14} />
              )}
            </button>
            <button
              title="Step forward"
              aria-label="Step simulation forward"
              onClick={() => simulate("step")}
            >
              <StepForward size={14} />
            </button>
            <span
              aria-label="Elapsed simulation time"
              title="Elapsed simulation time"
            >
              {formatSimulationClock(data.simulation?.clock || 0)}
            </span>
            <select
              aria-label="Simulation speed"
              value={data.simulation?.speed || 1}
              onChange={(e) => simulate("speed", Number(e.target.value))}
            >
              {[0.5, 1, 2, 5, 10].map((v) => (
                <option key={v} value={v}>
                  {v}×
                </option>
              ))}
            </select>
          </div>
        </div>
        {page === "Command Center" ? (
          <div className="command-layout">
            <section className="incident-queue">
              <div className="queue-heading">
                <div>
                  <div className="eyebrow">INCIDENT QUEUE</div>
                  <h2>
                    {filtered.length} <span>incidents shown</span>
                  </h2>
                </div>
                <button
                  className="add-button"
                  title="Create incident"
                  aria-label="Create incident"
                  onClick={() => setModal("incident")}
                >
                  <Plus size={18} />
                </button>
              </div>
              <div className="queue-filters">
                <div className="search-input">
                  <Search size={14} />
                  <input
                    aria-label="Search incidents"
                    placeholder="Search incidents…"
                    value={filter.search}
                    onChange={(e) =>
                      setFilter({ ...filter, search: e.target.value })
                    }
                  />
                  <SlidersHorizontal size={13} />
                </div>
                <div className="filter-grid">
                  <Field label="SEVERITY">
                    <select
                      aria-label="Severity filter"
                      value={filter.severity}
                      onChange={(e) =>
                        setFilter({ ...filter, severity: e.target.value })
                      }
                    >
                      <option value="all">All severities</option>
                      {["CRITICAL", "HIGH", "MEDIUM", "LOW"].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="STATUS">
                    <select
                      aria-label="Status filter"
                      value={filter.status}
                      onChange={(e) =>
                        setFilter({ ...filter, status: e.target.value })
                      }
                    >
                      <option value="all">All statuses</option>
                      {[
                        "NEW",
                        "VALIDATING",
                        "TRIAGED",
                        "PENDING",
                        "ASSIGNED",
                        "EN_ROUTE",
                        "ON_SITE",
                        "COMPLETED",
                        "CANCELLED",
                        "BLOCKED",
                        "ESCALATED",
                      ].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="TYPE">
                    <select
                      aria-label="Incident type filter"
                      value={filter.type}
                      onChange={(e) =>
                        setFilter({ ...filter, type: e.target.value })
                      }
                    >
                      <option value="all">All incident types</option>
                      {Array.from(new Set(incidents.map((i) => i.type))).map(
                        (v) => (
                          <option key={v}>{v}</option>
                        ),
                      )}
                    </select>
                  </Field>
                  <Field label="OPERATOR">
                    <select
                      aria-label="Operator filter"
                      value={filter.operator}
                      onChange={(e) =>
                        setFilter({ ...filter, operator: e.target.value })
                      }
                    >
                      <option value="all">All operators</option>
                      <option value="assigned">Assigned</option>
                      <option value="unassigned">Unassigned</option>
                    </select>
                  </Field>
                </div>
                <div className="queue-sort">
                  <span>
                    <span className="live-dot" /> Live incident feed
                  </span>
                  <select
                    aria-label="Sort incidents"
                    value={filter.sort}
                    onChange={(e) =>
                      setFilter({ ...filter, sort: e.target.value })
                    }
                  >
                    {["priority", "time", "distance", "status"].map((v) => (
                      <option key={v} value={v}>
                        {label(v)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="incident-list">
                {filtered.length ? (
                  filtered.map((i) => (
                    <button
                      key={i.id}
                      className={
                        "incident-card " +
                        (selected?.id === i.id ? "active" : "")
                      }
                      onClick={() => choose(i)}
                    >
                      <div className="card-top">
                        <span className="mono">{i.id}</span>
                        <Badge tone={severityTone(i.severity)}>
                          {i.severity}
                        </Badge>
                      </div>
                      <h3>
                        {i.type.toLowerCase().includes("fire") ? (
                          <Flame size={15} />
                        ) : i.capabilities?.includes("medical") ? (
                          <HeartPulse size={15} />
                        ) : (
                          <Radio size={15} />
                        )}{" "}
                        {i.title || label(i.type)}
                      </h3>
                      <p>{i.description}</p>
                      <div className="card-badges">
                        <Badge tone={i.assigned_team ? "green" : "cyan"}>
                          {label(i.status)}
                        </Badge>
                        <Badge>{i.mode ? label(i.mode) : "Normal"}</Badge>
                        {i.affected > 1 && (
                          <span className="people-count">
                            <Users size={11} />
                            {i.affected}
                          </span>
                        )}
                      </div>
                      <div className="card-foot">
                        <span>
                          <MapPinned size={11} />
                          {i.location}
                        </span>
                        <time>{time(i.created_at)}</time>
                      </div>
                    </button>
                  ))
                ) : (
                  <Empty>No incidents match these filters.</Empty>
                )}
              </div>
              <footer className="queue-footer">
                <Shield size={12} /> Human approval required for dispatch
              </footer>
            </section>
            <div className="map-column">
              <OperationsMap
                data={{ ...data, incidents: arrived }}
                selected={selected}
                onSelect={choose}
                route={activeRoute}
                onRoad={(id, blocked) => {
                  run("/roads/" + id, { blocked }, "PATCH").then(() => {
                    setRoute(null);
                    setRecommendation(null);
                  });
                }}
              />
              <div className="activity-strip">
                <span className="activity-label">
                  <Activity size={13} /> OPERATIONS FEED
                </span>
                <span>
                  {(data.audit || []).at(-1)?.action
                    ? `${label(data.audit.at(-1).action)} · ${data.audit.at(-1).entity_id || data.audit.at(-1).entity || ""}`
                    : "System initialized · Awaiting operator actions"}
                </span>
                <span className="feed-time">
                  {time((data.audit || []).at(-1)?.created_at)}
                </span>
              </div>
            </div>
            <aside className="detail-panel">
              {selected ? (
                <>
                  <div className="detail-heading">
                    <div className="detail-id">
                      <span className="mono">{selected.id}</span>
                      <Badge tone={severityTone(selected.severity)}>
                        {selected.severity}
                      </Badge>
                    </div>
                    <h2>{selected.title || label(selected.type)}</h2>
                    <p>{selected.description}</p>
                    <div className="detail-location">
                      <MapPinned size={13} />
                      {selected.location}
                      <span>·</span>
                      {label(selected.mode || "normal")}
                    </div>
                  </div>
                  <div className="detail-tabs">
                    {[
                      "Overview",
                      "Triage",
                      "Dispatch",
                      "Resources",
                      "Route",
                      "History",
                      "Details",
                    ].map((t) => (
                      <button
                        key={t}
                        className={t === tab ? "active" : ""}
                        onClick={() => setTab(t)}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                  <div className="detail-body">
                    {tab === "Overview" && (
                      <>
                        <div className="section-label">
                          RECOMMENDED ACTION <Zap size={12} />
                        </div>
                        <div className="recommendation-card">
                          <div className="recommend-icon">
                            <GitBranch size={18} />
                          </div>
                          <b>
                            {selected.assigned_team
                              ? "Monitor response progress"
                              : "Review & prepare dispatch"}
                          </b>
                          <p>
                            {selected.assigned_team
                              ? `Team ${selected.assigned_team} is assigned. Track arrival and update the incident lifecycle.`
                              : "Validate incident information and generate an explainable, resource-safe response plan."}
                          </p>
                          <button
                            className="text-button"
                            onClick={recommend}
                            disabled={busy}
                          >
                            Generate recommendation <ChevronRight size={13} />
                          </button>
                        </div>
                        <div className="section-label">INCIDENT SNAPSHOT</div>
                        <div className="snapshot-grid">
                          <div>
                            <small>Current status</small>
                            <Badge tone="cyan">{label(selected.status)}</Badge>
                          </div>
                          <div>
                            <small>Affected people</small>
                            <b>
                              <Users size={14} />
                              {selected.affected}
                            </b>
                          </div>
                          <div>
                            <small>Service estimate</small>
                            <b>
                              <Clock size={14} />
                              {selected.service_duration} min
                            </b>
                          </div>
                          <div>
                            <small>Priority score</small>
                            <b className="accent">
                              {Number(selected.priority_score || 0).toFixed(1)}
                            </b>
                          </div>
                        </div>
                        <div className="section-label">
                          REQUIRED CAPABILITIES
                        </div>
                        <div className="tag-row">
                          {(selected.capabilities || []).map((c: string) => (
                            <Badge key={c} tone="cyan">
                              <Check size={11} />
                              {label(c)}
                            </Badge>
                          ))}
                        </div>
                        <div className="section-label">ASSIGNMENT</div>
                        <div className="assignment-card">
                          <div className="team-icon">
                            <Truck size={18} />
                          </div>
                          <div>
                            <b>
                              {selected.assigned_team || "Awaiting dispatch"}
                            </b>
                            <small>
                              {selected.assigned_operator ||
                                "No operator assigned"}
                            </small>
                          </div>
                          <Badge
                            tone={selected.assigned_team ? "green" : "amber"}
                          >
                            {selected.assigned_team ? "Assigned" : "Pending"}
                          </Badge>
                        </div>
                        <div className="section-label">OPERATOR ACTIONS</div>
                        <div className="action-grid">
                          <button onClick={() => setTab("Triage")}>
                            <Shield size={14} /> Review triage
                          </button>
                          <button onClick={() => setModal("edit")}>
                            <SlidersHorizontal size={14} /> Edit incident
                          </button>
                        </div>
                        <div className="training-note">
                          <Shield size={13} />
                          <p>
                            Educational decision support using synthetic data.
                            Scores are not medically validated.
                          </p>
                        </div>
                      </>
                    )}
                    {tab === "Triage" && (
                      <>
                        <div className="section-label">VALIDATION & TRIAGE</div>
                        <div className="triage-status" role="status">
                          <div>
                            <span>Current status</span>
                            <Badge tone="cyan">{label(selected.status)}</Badge>
                          </div>
                          <p id="triage-action-description">
                            {triageAction.description}
                          </p>
                          {triageAction.nextStatus && (
                            <small>
                              Next stage: {label(triageAction.nextStatus)}
                            </small>
                          )}
                        </div>
                        <button
                          className="primary full"
                          disabled={busy || triageAction.disabled}
                          aria-describedby="triage-action-description"
                          aria-busy={busy && !!triageAction.nextStatus}
                          onClick={() =>
                            triageAction.nextStatus
                              ? requestTransition(triageAction.nextStatus)
                              : setTab(triageAction.tab || "History")
                          }
                        >
                          {busy && triageAction.nextStatus
                            ? "Saving validation…"
                            : triageAction.label}{" "}
                          <ChevronRight size={15} />
                        </button>
                        {(selected.validation_warnings || []).map(
                          (warning: string) => (
                            <div className="inline-error" key={warning}>
                              {warning}
                            </div>
                          ),
                        )}
                        <div className="checklist">
                          {[
                            ["Location provided", !!selected.location],
                            ["Description available", !!selected.description],
                            ["Population recorded", selected.affected > 0],
                            [
                              "Capabilities defined",
                              !!selected.capabilities?.length,
                            ],
                          ].map(([n, v]) => (
                            <div key={String(n)}>
                              <CheckCircle2
                                size={15}
                                className={v ? "green-text" : "amber-text"}
                              />
                              <span>{n}</span>
                              <Badge tone={v ? "green" : "amber"}>
                                {v ? "Complete" : "Missing"}
                              </Badge>
                            </div>
                          ))}
                        </div>
                        <Field label="Severity">
                          <select
                            value={selected.severity}
                            disabled={
                              busy ||
                              !canUpdateIncidents ||
                              ["COMPLETED", "CANCELLED"].includes(
                                selected.status,
                              )
                            }
                            onChange={(e) =>
                              run(
                                "/incidents/" + selected.id,
                                { severity: e.target.value },
                                "PATCH",
                              )
                            }
                          >
                            {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((s) => (
                              <option key={s}>{s}</option>
                            ))}
                          </select>
                        </Field>
                        <div className="lifecycle">
                          {[
                            "NEW",
                            "VALIDATING",
                            "TRIAGED",
                            "PENDING",
                            "ASSIGNED",
                            "EN_ROUTE",
                            "ON_SITE",
                            "COMPLETED",
                          ].map((s) => (
                            <span
                              key={s}
                              className={selected.status === s ? "current" : ""}
                            >
                              {label(s)}
                            </span>
                          ))}
                        </div>

                        <button
                          className="danger-button full"
                          disabled={
                            busy ||
                            !canUpdateIncidents ||
                            ["COMPLETED", "CANCELLED", "ESCALATED"].includes(
                              selected.status,
                            )
                          }
                          onClick={() => transition("ESCALATED")}
                        >
                          Escalate incident
                        </button>
                      </>
                    )}
                    {tab === "Dispatch" && (
                      <>
                        <div className="section-label">
                          DISPATCH PLANNER{" "}
                          <Badge
                            tone={data.engine_available ? "green" : "amber"}
                          >
                            {data.engine_available
                              ? "ENGINE ONLINE"
                              : "ENGINE UNAVAILABLE"}
                          </Badge>
                        </div>
                        {recommendation ? (
                          <>
                            <div
                              className={
                                "recommendation-card " +
                                (!recommendation.feasible ? "warning" : "")
                              }
                            >
                              <Badge
                                tone={recommendation.feasible ? "green" : "red"}
                              >
                                {recommendation.feasible
                                  ? "FEASIBLE PLAN"
                                  : "NO FEASIBLE PLAN"}
                              </Badge>
                              <h3>
                                {recommendation.team_id ||
                                  "Resource constraints"}
                              </h3>
                              <p>{recommendation.explanation}</p>
                              <div className="plan-stats">
                                <span>
                                  Travel estimate
                                  <b>
                                    {Number(
                                      recommendation.estimated_minutes || 0,
                                    ).toFixed(1)}{" "}
                                    min
                                  </b>
                                </span>
                                <span>
                                  Planning score
                                  <b>
                                    {Number(recommendation.score || 0).toFixed(
                                      1,
                                    )}
                                  </b>
                                </span>
                              </div>
                            </div>
                            {recommendation.shelter && (
                              <p className="subtle">
                                Suggested shelter:{" "}
                                {recommendation.shelter.name ||
                                  recommendation.shelter.id ||
                                  recommendation.shelter}
                              </p>
                            )}
                            <button
                              className="primary full"
                              disabled={busy || !recommendation.feasible}
                              onClick={async () => {
                                if (
                                  await run(
                                    `/incidents/${selected.id}/dispatch`,
                                    {
                                      team_id: recommendation.team_id,
                                      recommendation_id: recommendation.id,
                                    },
                                  )
                                ) {
                                  setMessage({
                                    text: "Dispatch committed. Team and supplies reserved.",
                                  });
                                  setRecommendation(null);
                                }
                              }}
                            >
                              <Check size={15} /> Approve dispatch
                            </button>
                            <button
                              className="full"
                              onClick={async () => {
                                if (
                                  await run(
                                    `/recommendations/${recommendation.id}/reject`,
                                    { reason: "Operator rejected plan" },
                                  )
                                ) {
                                  setRecommendation(null);
                                  setMessage({
                                    text: "Recommendation rejected and recorded.",
                                  });
                                }
                              }}
                            >
                              Reject suggestion
                            </button>
                            <div className="section-label">
                              ALTERNATIVES & CONSTRAINTS
                            </div>
                            {[
                              ...(recommendation.alternatives || []),
                              ...(recommendation.rejected || []),
                            ].map((a: any, i: number) => (
                              <div className="alternative" key={i}>
                                <b>{a.team_id || a.name}</b>
                                <p>
                                  {a.reason ||
                                    a.explanation ||
                                    `${a.estimated_minutes || a.travel_time || 0} min estimated`}
                                </p>
                                {a.team_id && (
                                  <button
                                    className="text-button"
                                    onClick={() =>
                                      run(
                                        `/incidents/${selected.id}/${selected.assigned_team ? "reassign" : "dispatch"}`,
                                        { team_id: a.team_id },
                                      )
                                    }
                                  >
                                    Assign this team
                                  </button>
                                )}
                              </div>
                            ))}
                          </>
                        ) : (
                          <>
                            <p className="subtle">
                              Compute compatible teams, available supplies,
                              network reachability and estimated travel time.
                            </p>
                            <button
                              className="primary full"
                              disabled={busy}
                              onClick={recommend}
                            >
                              <GitBranch size={15} /> Generate dispatch plan
                            </button>
                          </>
                        )}
                        <div className="section-label">RESPONSE LIFECYCLE</div>
                        <Field label="Update operational status">
                          <select
                            aria-label="Incident lifecycle status"
                            value={selected.status}
                            onChange={(e) => requestTransition(e.target.value)}
                          >
                            {[
                              "NEW",
                              "VALIDATING",
                              "TRIAGED",
                              "PENDING",
                              "ASSIGNED",
                              "EN_ROUTE",
                              "ON_SITE",
                              "COMPLETED",
                              "BLOCKED",
                              "ESCALATED",
                              "CANCELLED",
                            ].map((s) => (
                              <option key={s}>{s}</option>
                            ))}
                          </select>
                        </Field>
                        <button
                          className="full"
                          onClick={() => transition("COMPLETED")}
                        >
                          Resolve & release resources
                        </button>
                      </>
                    )}
                    {tab === "Resources" && (
                      <>
                        <div className="section-label">
                          RESOURCE REQUIREMENTS
                        </div>
                        {Object.entries(selected.required_resources || {}).map(
                          ([k, v]) => (
                            <div className="resource-requirement" key={k}>
                              <div>
                                <b>{label(k)}</b>
                                <small>{String(v)} units required</small>
                              </div>
                              <Badge
                                tone={
                                  (data.resources || [])
                                    .filter((r: any) => r.category === k)
                                    .reduce(
                                      (s: number, r: any) => s + r.available,
                                      0,
                                    ) >= Number(v)
                                    ? "green"
                                    : "red"
                                }
                              >
                                {(data.resources || [])
                                  .filter((r: any) => r.category === k)
                                  .reduce(
                                    (s: number, r: any) => s + r.available,
                                    0,
                                  )}{" "}
                                available
                              </Badge>
                            </div>
                          ),
                        )}
                        <button
                          className="full"
                          onClick={() => setPage("Resources")}
                        >
                          Open resource inventory
                        </button>
                      </>
                    )}
                    {tab === "Route" && (
                      <>
                        <div className="section-label">GRAPH ROUTING</div>
                        <p className="subtle">
                          Routes use the bundled road network and respect
                          blocked edges. Select a start node below.
                        </p>
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            let start = new FormData(e.currentTarget).get(
                              "start",
                            );
                            const incidentId = selected.id;
                            const r = await run("/routes", {
                              start,
                              goal: selected.node_id,
                              algorithm: "dijkstra",
                            });
                            if (r && selectedRef.current === incidentId) {
                              setRoute({ incidentId, scenarioId: data.scenario.id, value: r });
                              setMessage({
                                text: "Computed route displayed on the map.",
                              });
                            }
                          }}
                        >
                          <Field label="Start node">
                            <select name="start">
                              {(data.nodes || []).map((n: any) => (
                                <option value={n.id} key={n.id}>
                                  {n.name || n.id}
                                </option>
                              ))}
                            </select>
                          </Field>
                          <Submit busy={busy}>Calculate route</Submit>
                        </form>
                        {activeRoute && (
                          <div className="route-summary">
                            <b>
                              {activeRoute.reachable === false
                                ? "Destination unreachable"
                                : "Route calculated"}
                            </b>
                            <p>
                              Distance:{" "}
                              {Number(
                                activeRoute.distance || activeRoute.total_distance || 0,
                              ).toFixed(2)}{" "}
                              km
                            </p>
                            <p>
                              Travel:{" "}
                              {Number(
                                activeRoute.travel_time ||
                                  activeRoute.cost ||
                                  activeRoute.distance ||
                                  0,
                              ).toFixed(1)}{" "}
                              min
                            </p>
                            <p>
                              {(activeRoute.path || [])
                                .map((p: any) => p.id || p)
                                .join(" → ")}
                            </p>
                          </div>
                        )}
                        <p className="subtle">
                          Use “Edit road restrictions” on the map to block an
                          edge. Generate a new route after editing.
                        </p>
                      </>
                    )}
                    {tab === "History" && (
                      <>
                        <div className="section-label">INCIDENT TIMELINE</div>
                        <div className="timeline">
                          {(selected.history || []).map((h: any, i: number) => (
                            <div key={i}>
                              <i />
                              <small>
                                {time(h.created_at || h.timestamp || h.time)}
                              </small>
                              <b>
                                {label(h.action || h.status || h.to_status)}
                              </b>
                              <p>{h.note || h.description || h.details}</p>
                            </div>
                          ))}
                        </div>
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            let f = new FormData(e.currentTarget);
                            if (
                              await run(
                                "/incidents/" + selected.id,
                                { note: String(f.get("note")) },
                                "PATCH",
                              )
                            )
                              e.currentTarget?.reset();
                          }}
                        >
                          <Field label="Add operator note">
                            <textarea
                              name="note"
                              required
                              placeholder="Record context or a decision…"
                            />
                          </Field>
                          <Submit>Save note</Submit>
                        </form>
                        {(selected.notes || []).map((n: any, i: number) => (
                          <p className="subtle" key={i}>
                            {typeof n === "string" ? n : n.text || n.note}
                          </p>
                        ))}
                      </>
                    )}
                    {tab === "Details" && (
                      <>
                        <div className="section-label">RECORD DETAILS</div>
                        <dl className="record-details">
                          {[
                            "id",
                            "scenario_id",
                            "node_id",
                            "arrival_time",
                            "created_at",
                            "updated_at",
                            "assigned_operator",
                          ].map((k) => (
                            <div key={k}>
                              <dt>{label(k)}</dt>
                              <dd>{String(selected[k] ?? "—")}</dd>
                            </div>
                          ))}
                        </dl>
                        <Badge tone="cyan">SYNTHETIC RECORD</Badge>
                        <button
                          className="danger-button full"
                          onClick={() => setModal("delete")}
                        >
                          Delete unassigned incident
                        </button>
                      </>
                    )}
                  </div>
                </>
              ) : (
                <Empty>Select an incident to inspect its response plan.</Empty>
              )}
              <div className="detail-footer">
                <span className="live-dot" /> All changes are audited{" "}
                <Shield size={12} />
              </div>
            </aside>
          </div>
        ) : (
          <Suspense
            fallback={
              <div className="workspace">
                <Empty>Loading operations workspace…</Empty>
              </div>
            }
          >
            <Workspace
              key={page}
              page={page}
              data={data}
              act={act}
              setPage={setPage}
              selectIncident={(i) => {
                choose(i);
                setPage("Command Center");
              }}
              setModal={setModal}
            />
          </Suspense>
        )}
        <footer className="system-footer">
          <div>
            <span className="live-dot" />{" "}
            {state.error
              ? "Connection error"
              : data.engine_available
                ? "All systems operational"
                : "Engine unavailable"}{" "}
            <span className="footer-separator" />{" "}
            {data.engine_available
              ? "C++ engine connected"
              : "C++ engine unavailable"}
            <span className="footer-separator" /> SQLite persistent storage
          </div>
          <span>
            <Shield size={11} /> SYNTHETIC TRAINING ENVIRONMENT
            <span className="footer-separator" />
            {label(user.role)}
          </span>
        </footer>
      </main>
      {message && (
        <div
          className={"toast " + (message.error ? "error" : "")}
          role="status"
        >
          {message.error ? (
            <AlertTriangle size={18} />
          ) : (
            <CheckCircle2 size={18} />
          )}
          <span>{message.text}</span>
          <button
            className="icon-btn"
            aria-label="Dismiss notification"
            onClick={() => setMessage(null)}
          >
            <X size={14} />
          </button>
        </div>
      )}
      {notifications && (
        <div className="notification-panel">
          <header>
            <h2>Notifications</h2>
            <button
              className="icon-btn"
              aria-label="Close notifications"
              onClick={() => setNotifications(false)}
            >
              <X size={18} />
            </button>
          </header>
          {(data.notifications || [])
            .filter((n: any) => !n.dismissed)
            .map((n: any) => (
              <article key={n.id} className={n.read ? "read" : ""}>
                <div>
                  <Badge tone={n.severity === "critical" ? "red" : "amber"}>
                    {label(n.severity || "info")}
                  </Badge>
                  <time>{time(n.created_at)}</time>
                </div>
                <h3>{n.title || label(n.type)}</h3>
                <p>{n.message}</p>
                <button
                  className="text-button"
                  onClick={() =>
                    run("/notifications/" + n.id, { read: true }, "PATCH")
                  }
                >
                  Mark read
                </button>
                <button
                  className="text-button"
                  onClick={() =>
                    run("/notifications/" + n.id, { dismissed: true }, "PATCH")
                  }
                >
                  Dismiss
                </button>
              </article>
            ))}
          {!data.notifications?.length && <Empty>No notifications.</Empty>}
        </div>
      )}
      {modal === "incident" && (
        <Modal title="Create synthetic incident" onClose={() => setModal("")}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const r = await run("/incidents", newIncident);
              if (r) {
                setModal("");
                choose(r);
                setPage("Command Center");
                setMessage({
                  text: "Incident created and added to the live queue.",
                });
              }
            }}
          >
            <div className="form-grid">
              <Field label="Incident type">
                <select
                  value={newIncident.type}
                  onChange={(e) => {
                    let type = e.target.value;
                    setNewIncident({
                      ...newIncident,
                      type,
                      title: type,
                      capabilities: [
                        type.toLowerCase().includes("fire")
                          ? "fire"
                          : type.toLowerCase().includes("rescue")
                            ? "rescue"
                            : "medical",
                      ],
                    });
                  }}
                >
                  {[
                    "Medical assistance",
                    "Road accident",
                    "Structure fire",
                    "Flood rescue",
                    "Missing person",
                    "Utility failure",
                    "Non-emergency",
                  ].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </Field>
              <Field label="Severity">
                <select
                  value={newIncident.severity}
                  onChange={(e) =>
                    setNewIncident({ ...newIncident, severity: e.target.value })
                  }
                >
                  {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </Field>
              <Field label="Location">
                <input
                  required
                  value={newIncident.location}
                  onChange={(e) =>
                    setNewIncident({ ...newIncident, location: e.target.value })
                  }
                />
              </Field>
              <Field label="Network node">
                <select
                  value={newIncident.node_id}
                  onChange={(e) =>
                    setNewIncident({ ...newIncident, node_id: e.target.value })
                  }
                >
                  {(data.nodes || []).map((n: any) => (
                    <option value={n.id} key={n.id}>
                      {n.name || n.id}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Affected people">
                <input
                  type="number"
                  min="1"
                  max="10000"
                  value={newIncident.affected}
                  onChange={(e) =>
                    setNewIncident({
                      ...newIncident,
                      affected: Number(e.target.value),
                    })
                  }
                />
              </Field>
              <Field label="Estimated service (minutes)">
                <input
                  type="number"
                  min="1"
                  max="1000"
                  value={newIncident.service_duration}
                  onChange={(e) =>
                    setNewIncident({
                      ...newIncident,
                      service_duration: Number(e.target.value),
                    })
                  }
                />
              </Field>
            </div>
            <Field label="Description">
              <textarea
                required
                value={newIncident.description}
                onChange={(e) =>
                  setNewIncident({
                    ...newIncident,
                    description: e.target.value,
                  })
                }
                placeholder="Describe the synthetic incident and response needs…"
              />
            </Field>
            <Submit busy={busy}>Create incident</Submit>
          </form>
        </Modal>
      )}
      {modal === "scenario" && (
        <Modal
          title="Generate a synthetic scenario"
          onClose={() => setModal("")}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run("/scenarios/generate", scenario)) {
                setModal("");
                setSelectedId("");
                setRoute(null);
                setRecommendation(null);
                setMessage({
                  text: "New scenario generated. Previous scenarios are preserved.",
                });
              }
            }}
          >
            <p className="subtle">
              Generate linked incidents, teams, supplies, shelters and roads.
              The seed reproduces the same initial conditions.
            </p>
            <Field label="Scenario template">
              <select
                value={scenario.template}
                onChange={(e) =>
                  setScenario({ ...scenario, template: e.target.value })
                }
              >
                {[
                  "normal",
                  "flood",
                  "earthquake",
                  "cyclone",
                  "fire",
                  "event",
                  "shortage",
                  "roadblock",
                  "deadlock",
                  "custom",
                ].map((s) => (
                  <option key={s} value={s}>
                    {label(s)}
                  </option>
                ))}
              </select>
            </Field>
            <div className="form-grid">
              <Field label="Incident count">
                <select
                  value={scenario.count}
                  onChange={(e) =>
                    setScenario({ ...scenario, count: Number(e.target.value) })
                  }
                >
                  {[25, 50, 100, 500, 1000].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </Field>
              <Field label="Random seed">
                <input
                  type="number"
                  min="0"
                  value={scenario.seed}
                  onChange={(e) =>
                    setScenario({ ...scenario, seed: Number(e.target.value) })
                  }
                />
              </Field>
              <Field label="Response teams">
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={scenario.teams}
                  onChange={(e) =>
                    setScenario({ ...scenario, teams: Number(e.target.value) })
                  }
                />
              </Field>
              <Field label="Road blockage fraction">
                <input
                  type="number"
                  min="0"
                  max=".8"
                  step=".01"
                  value={scenario.road_blockage}
                  onChange={(e) =>
                    setScenario({
                      ...scenario,
                      road_blockage: Number(e.target.value),
                    })
                  }
                />
              </Field>
            </div>
            <Submit busy={busy}>
              <Zap size={15} /> Generate scenario
            </Submit>
          </form>
        </Modal>
      )}
      {modal === "edit" && selected && (
        <Modal title="Update incident" onClose={() => setModal("")}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              let f = new FormData(e.currentTarget);
              if (
                await run(
                  "/incidents/" + selected.id,
                  {
                    title: f.get("title"),
                    description: f.get("description"),
                    affected: Number(f.get("affected")),
                    location: f.get("location"),
                  },
                  "PATCH",
                )
              )
                setModal("");
            }}
          >
            {["title", "location", "description", "affected"].map((k) => (
              <Field key={k} label={label(k)}>
                <input
                  name={k}
                  type={k === "affected" ? "number" : "text"}
                  min={k === "affected" ? 1 : undefined}
                  required
                  defaultValue={selected[k] || selected.type}
                />
              </Field>
            ))}
            <Submit busy={busy}>Save changes</Submit>
          </form>
        </Modal>
      )}
      {modal === "restart-validation" && selected && (
        <Modal title="Restart validation?" onClose={() => setModal("")}>
          <p className="subtle">
            Incident {selected.id} currently has team {selected.assigned_team}{" "}
            assigned. Restarting validation will release that team and all
            reserved resources, and return this incident to VALIDATING. Review
            and approve a new dispatch plan after triage.
          </p>
          <button
            className="primary full"
            disabled={busy}
            onClick={async () => {
              if (await transition("VALIDATING", true)) {
                setModal("");
                setTab("Triage");
              }
            }}
          >
            Confirm restart validation
          </button>
          <button className="full" disabled={busy} onClick={() => setModal("")}>
            Keep current response
          </button>
        </Modal>
      )}
      {modal === "delete" && selected && (
        <Modal title="Delete incident?" onClose={() => setModal("")}>
          <p className="subtle">
            This deletes {selected.id}. Assigned incidents must be cancelled and
            their resources released first.
          </p>
          <button
            className="danger-button"
            onClick={async () => {
              if (await run("/incidents/" + selected.id, undefined, "DELETE")) {
                setModal("");
                setSelectedId("");
              }
            }}
          >
            Delete incident
          </button>
        </Modal>
      )}
      {modal === "password" && (
        <Modal title="Change local password" onClose={() => setModal("")}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (
                await run("/auth/password", {
                  current_password: f.get("current"),
                  new_password: f.get("password"),
                })
              ) {
                setModal("");
                setMessage({
                  text: "Password changed. Sign in again with your new password.",
                });
              }
            }}
          >
            <Field label="Current password">
              <input
                name="current"
                type="password"
                required
                autoComplete="current-password"
              />
            </Field>
            <Field label="New password (at least 12 characters)">
              <input
                name="password"
                type="password"
                required
                minLength={12}
                autoComplete="new-password"
              />
            </Field>
            <Submit busy={busy}>Update password</Submit>
          </form>
        </Modal>
      )}
    </div>
  );
}
function Metric({ value, label: caption, icon, tone }: any) {
  return (
    <div className={"header-metric " + tone}>
      <div>
        {icon}
        <strong>{value}</strong>
      </div>
      <span>{caption}</span>
    </div>
  );
}
