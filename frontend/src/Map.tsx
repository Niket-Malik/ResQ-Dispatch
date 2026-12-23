import type { RecordData } from "./lib";
import { useState, useRef } from "react";
import {
  Plus,
  Minus,
  LocateFixed,
  Maximize,
  Minimize,
  Layers,
  Search,
  Navigation,
  X,
} from "lucide-react";
import { Badge, label } from "./lib";
const districts = [
  ["NORTH YORK", 480, 65],
  ["FOREST HILL", 285, 195],
  ["ROSEDALE", 590, 210],
  ["THE ANNEX", 355, 350],
  ["CABBAGETOWN", 735, 360],
  ["KENSINGTON", 355, 505],
  ["DOWNTOWN", 600, 510],
  ["REGENT PARK", 850, 480],
  ["QUEEN WEST", 310, 660],
  ["ENTERTAINMENT DISTRICT", 600, 680],
  ["LIBERTY VILLAGE", 155, 760],
  ["HARBOURFRONT", 705, 800],
  ["TORONTO ISLANDS", 700, 930],
];
const streetNames = [
  "Davenport Rd",
  "Dupont St",
  "Bloor St W",
  "College St",
  "Dundas St W",
  "Queen St W",
  "King St W",
  "Front St W",
];
export default function OperationsMap({
  data,
  selected,
  onSelect,
  route,
  onRoad,
}: {
  data: RecordData;
  selected: any;
  onSelect: (v: any) => void;
  route: any;
  onRoad: (id: string, blocked: boolean) => void;
}) {
  const [zoom, setZoom] = useState(1),
    [pan, setPan] = useState({ x: 0, y: 0 }),
    [fullscreen, setFullscreen] = useState(false),
    [search, setSearch] = useState(""),
    [layerPanel, setLayerPanel] = useState(true),
    [layers, setLayers] = useState<Record<string, boolean>>({
      Incidents: true,
      Clusters: true,
      Responders: true,
      Shelters: true,
      Warehouses: false,
      "Disaster zones": true,
      Heatmap: false,
      "Blocked roads": true,
      "Route lines": true,
    }),
    [roadEdit, setRoadEdit] = useState(false),
    [clusterPopup, setClusterPopup] = useState<any[]>([]);
  const drag = useRef<any>(null);
  const incidents = data.incidents || [],
    teams = data.teams || [],
    shelters = data.shelters || [];
  const p = (v: any, i: number) => ({
    x: Number(v.x ?? v.location?.x ?? 170 + ((i * 131) % 670)),
    y: Number(v.y ?? v.location?.y ?? 180 + ((i * 97) % 590)),
  });
  const visibleIncidents = incidents.filter(
    (incident: any) =>
      incident.id === selected?.id ||
      !["COMPLETED", "CANCELLED"].includes(incident.status),
  );
  const incidentGroups = new Map<string, any[]>();
  for (const incident of visibleIncidents) {
    const key = incident.node_id || `${incident.x},${incident.y}`;
    incidentGroups.set(key, [...(incidentGroups.get(key) || []), incident]);
  }
  const markerIncidents = layers.Clusters
    ? Array.from(incidentGroups.values()).flatMap((group) =>
        group.length < 2
          ? group
          : group.some((i) => i.id === selected?.id)
            ? group.filter((i) => i.id === selected?.id)
            : [
                {
                  ...group[0],
                  id: "cluster-" + group[0].node_id,
                  __cluster: group,
                },
              ],
      )
    : visibleIncidents;
  const reset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };
  const focus = () => {
    let v = incidents.find((v: any) =>
      (v.id + " " + v.type + " " + v.location)
        .toLowerCase()
        .includes(search.toLowerCase()),
    );
    if (v) {
      onSelect(v);
      setSearch("");
    }
  };
  const points = route?.path || route?.nodes || route?.route?.path || [];
  const nodes = data.nodes || [];
  const pathPoints = points
    .map((v: any) =>
      typeof v === "object"
        ? v
        : nodes.find((n: any) => String(n.id) === String(v)),
    )
    .filter(Boolean)
    .map((v: any) => `${v.x},${v.y}`)
    .join(" ");
  return (
    <section className={"operations-map " + (fullscreen ? "fullscreen" : "")}>
      <div className="map-top">
        <div className="map-label">
          <span className="live-dot" /> TORONTO METROPOLITAN AREA{" "}
          <Badge tone="cyan">SYNTHETIC NETWORK</Badge>
        </div>
        <form
          className="map-search"
          onSubmit={(e) => {
            e.preventDefault();
            focus();
          }}
        >
          <Search size={14} />
          <input
            aria-label="Search map incidents"
            placeholder="Search location or incident"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <kbd>↵</kbd>
        </form>
      </div>
      <svg
        role="group"
        aria-label="Interactive synthetic Toronto operations map. Select incident markers to inspect incidents."
        className="map-svg"
        viewBox="0 0 1000 1000"
        preserveAspectRatio="xMidYMid meet"
        onWheel={(e) =>
          setZoom((z) => Math.max(0.7, Math.min(3, z - e.deltaY * 0.001)))
        }
        onPointerDown={(e) => {
          if (
            e.target == e.currentTarget ||
            (e.target as Element).classList.contains("map-land")
          ) {
            drag.current = {
              clientX: e.clientX,
              clientY: e.clientY,
              panX: pan.x,
              panY: pan.y,
            };
            e.currentTarget.setPointerCapture(e.pointerId);
          }
        }}
        onPointerMove={(e) => {
          if (drag.current)
            setPan({
              x: drag.current.panX + (e.clientX - drag.current.clientX),
              y: drag.current.panY + (e.clientY - drag.current.clientY),
            });
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
      >
        <defs>
          <pattern
            id="blocks"
            width="38"
            height="43"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(-12)"
          >
            <rect width="38" height="43" fill="#111f2b" />
            <rect
              x="4"
              y="4"
              width="28"
              height="31"
              rx="2"
              fill="#162632"
              stroke="#263845"
              strokeWidth=".65"
            />
            <path d="M0 0H38V43" stroke="#34434e" strokeWidth="2" fill="none" />
          </pattern>
          <radialGradient id="heat">
            <stop offset="0" stopColor="#ff5d35" stopOpacity=".4" />
            <stop offset="1" stopColor="#ff7a31" stopOpacity="0" />
          </radialGradient>
          <filter id="glow">
            <feGaussianBlur stdDeviation="5" />
          </filter>
        </defs>
        <g
          transform={`translate(${500 + pan.x},${500 + pan.y}) scale(${zoom}) translate(-500,-500)`}
        >
          <rect
            className="map-land"
            x="-2000"
            y="-2000"
            width="5000"
            height="5000"
            fill="url(#blocks)"
          />
          <path
            d="M-100 890Q100 830 230 850T470 820Q560 760 680 820T1110 735L1200 1200H-100Z"
            fill="#0b2331"
            stroke="#2a4a59"
            strokeWidth="3"
          />
          <path
            d="M757 -100Q695 150 803 280T813 520T1000 760"
            stroke="#102d34"
            strokeWidth="65"
            fill="none"
          />
          <path
            d="M757 -100Q695 150 803 280T813 520T1000 760"
            stroke="#183e48"
            strokeWidth="13"
            fill="none"
          />
          <path
            d="M130 35L245 80 270 225 158 230 102 150Z M430 100L480 130 460 260 410 240Z M830 600L960 635 990 740 870 720Z"
            fill="#193b31"
            opacity=".75"
          />
          {layers["Disaster zones"] && data.scenario?.template !== "normal" && (
            <>
              <path
                d="M-90 475L1030 180 1120 750 30 960Z"
                fill="#cd6d28"
                opacity=".13"
                stroke="#ffc268"
                strokeWidth="2"
                strokeDasharray="9 7"
              />
              <text
                x="430"
                y="295"
                fill="#dcac69"
                fontSize="11"
                letterSpacing="3"
                transform="rotate(-15,430,295)"
              >
                DISASTER RESPONSE PERIMETER
              </text>
            </>
          )}
          {layers.Heatmap &&
            incidents.map((v: any, i: number) => {
              const q = p(v, i);
              return (
                <circle
                  key={v.id}
                  {...{ cx: q.x, cy: q.y }}
                  r="100"
                  fill="url(#heat)"
                />
              );
            })}
          {Array.from({ length: 11 }, (_, i) => (
            <path
              key={"v" + i}
              d={`M${80 + i * 90} -100L${-130 + i * 110} 1000`}
              stroke={i === 6 ? "#797051" : "#3a4a55"}
              strokeWidth={i === 6 ? 5 : 3}
              opacity=".8"
            />
          ))}
          {streetNames.map((n, i) => (
            <g key={n}>
              <path
                d={`M-100 ${200 + i * 85}L1100 ${35 + i * 100}`}
                stroke={i === 2 || i === 5 ? "#696346" : "#3d4d58"}
                strokeWidth={i === 2 || i === 5 ? 5 : 3}
              />
              <text
                x={55 + (i % 3) * 60}
                y={181 + i * 82}
                fill="#81909a"
                fontSize="11"
                transform={`rotate(-8,${55 + (i % 3) * 60},${181 + i * 82})`}
                paintOrder="stroke"
                stroke="#111e28"
                strokeWidth="3"
              >
                {n}
              </text>
            </g>
          ))}
          <path
            d="M-60 790Q290 690 560 754T1110 695"
            fill="none"
            stroke="#746b4d"
            strokeWidth="7"
          />
          <text x="480" y="745" fill="#ad9f7a" fontSize="10">
            GARDINER EXPRESSWAY
          </text>
          {districts.map(([n, x, y]) => (
            <text
              key={n}
              x={x}
              y={y}
              textAnchor="middle"
              fill="#71818c"
              fontSize="12"
              letterSpacing="1.5"
              paintOrder="stroke"
              stroke="#101d27"
              strokeWidth="3"
            >
              {n}
            </text>
          ))}
          <text x="390" y="958" fill="#3d687e" fontSize="18" letterSpacing="10">
            LAKE ONTARIO
          </text>
          {layers["Blocked roads"] &&
            (data.roads || [])
              .filter((r: any) => r.blocked || roadEdit)
              .map((r: any) => {
                let a = nodes.find(
                    (n: any) => n.id === r.source || n.id === r.from_node,
                  ),
                  b = nodes.find(
                    (n: any) => n.id === r.target || n.id === r.to_node,
                  );
                if (!a || !b) return null;
                return (
                  <g
                    key={r.id}
                    onClick={() => roadEdit && onRoad(r.id, !r.blocked)}
                    className={roadEdit ? "clickable" : ""}
                  >
                    <path
                      d={`M${a.x} ${a.y}L${b.x} ${b.y}`}
                      stroke={r.blocked ? "#f76270" : "#668b98"}
                      strokeWidth={roadEdit ? 8 : 5}
                      strokeDasharray={r.blocked ? "7 5" : ""}
                    />
                    {r.blocked && (
                      <text
                        x={(a.x + b.x) / 2}
                        y={(a.y + b.y) / 2}
                        fill="#ff9299"
                        fontSize="16"
                      >
                        ×
                      </text>
                    )}
                  </g>
                );
              })}
          {layers["Route lines"] && pathPoints && (
            <polyline
              data-testid="selected-incident-route"
              points={pathPoints}
              fill="none"
              stroke="#40e2e7"
              strokeWidth="5"
              strokeDasharray="9 5"
              className="route-line"
            />
          )}
          {layers.Shelters &&
            shelters.map((s: any, i: number) => {
              let q = p(s, i + 5);
              return (
                <g key={s.id} transform={`translate(${q.x},${q.y})`}>
                  <title>
                    {s.name}: {s.occupancy}/{s.capacity} occupants
                  </title>
                  <rect
                    x="-13"
                    y="-13"
                    width="26"
                    height="26"
                    rx="7"
                    fill="#123d36"
                    stroke="#6dc7ad"
                    strokeWidth="2"
                  />
                  <text textAnchor="middle" y="5" fill="#8fe1c3" fontSize="15">
                    ⌂
                  </text>
                </g>
              );
            })}
          {layers.Warehouses &&
            (data.warehouses || []).map((s: any, i: number) => {
              let q = p(s, i + 8);
              return (
                <g key={s.id} transform={`translate(${q.x},${q.y})`}>
                  <rect
                    x="-13"
                    y="-13"
                    width="26"
                    height="26"
                    fill="#3c3353"
                    stroke="#bba1ed"
                  />
                  <text y="5" textAnchor="middle" fill="#d4c2ff">
                    W
                  </text>
                  <title>{s.name}</title>
                </g>
              );
            })}
          {layers.Responders &&
            teams.map((t: any, i: number) => {
              let q = p(t, i);
              return (
                <g key={t.id} transform={`translate(${q.x},${q.y})`}>
                  <title>
                    {t.name}:{" "}
                    {t.available
                      ? "Available"
                      : t.assigned_incident
                        ? "Assigned"
                        : "Unavailable"}
                  </title>
                  <circle
                    r="12"
                    fill={t.available ? "#0c9f80" : "#1c70b1"}
                    stroke="#6fe2c9"
                    strokeWidth="2"
                  />
                  <text
                    textAnchor="middle"
                    y="4"
                    fontSize="10"
                    fontWeight="700"
                    fill="#e3ffff"
                  >
                    {(t.capabilities || []).includes("fire")
                      ? "F"
                      : (t.capabilities || []).includes("medical")
                        ? "A"
                        : "R"}
                  </text>
                </g>
              );
            })}
          {layers.Incidents &&
            markerIncidents.map((v: any, i: number) => {
                let q = p(v, i),
                  critical = ["CRITICAL", "critical", 5, "5"].includes(
                    v.severity,
                  ),
                  color = critical
                    ? "#ff5369"
                    : ["HIGH", "high", 4, "4"].includes(v.severity)
                      ? "#f7ae4d"
                      : "#42c8e9",
                  active = selected?.id === v.id;
                if (v.__cluster)
                  return (
                    <g
                      role="button"
                      tabIndex={0}
                      key={v.id}
                      className="map-marker"
                      transform={`translate(${q.x},${q.y})`}
                      aria-label={`Show ${v.__cluster.length} clustered incidents`}
                      onClick={() => setClusterPopup(v.__cluster)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setClusterPopup(v.__cluster);
                        }
                      }}
                    >
                      <title>
                        {v.__cluster.length} incidents at {v.location}
                      </title>
                      <circle
                        r="20"
                        fill="#173847"
                        stroke="#5bbdcb"
                        strokeWidth="2"
                      />
                      <circle
                        r="26"
                        fill="none"
                        stroke="#5bbdcb"
                        opacity=".25"
                      />
                      <text
                        textAnchor="middle"
                        y="5"
                        fill="#c7f6fb"
                        fontSize="13"
                        fontWeight="700"
                      >
                        {v.__cluster.length}
                      </text>
                    </g>
                  );
                return (
                  <g
                    role="button"
                    tabIndex={0}
                    aria-label={"Select " + v.type + " " + v.id}
                    key={v.id}
                    transform={`translate(${q.x},${q.y})`}
                    className="map-marker"
                    onClick={() => onSelect(v)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelect(v);
                        }
                    }}
                  >
                    <title>
                      {label(v.type)} · {label(v.severity)} · {v.id}
                    </title>
                    {active && (
                      <>
                        <circle r="28" fill={color} opacity=".12" />
                        <circle
                          r="25"
                          fill="none"
                          stroke={color}
                          opacity=".65"
                        />
                        <circle
                          r="32"
                          fill="none"
                          stroke={color}
                          opacity=".2"
                        />
                      </>
                    )}
                    <circle
                      r={active ? 15 : 11}
                      fill="#102330"
                      stroke={color}
                      strokeWidth={active ? 3 : 2}
                    />
                    <circle r={active ? 7 : 5} fill={color} />
                    {active && (
                      <g transform="translate(22,-38)">
                        <rect
                          width="148"
                          height="31"
                          rx="5"
                          fill="#0a1522"
                          stroke="#3a5264"
                        />
                        <text x="10" y="20" fill="#edf7ff" fontSize="12">
                          {label(v.type).slice(0, 20)}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
        </g>
      </svg>
      <div className="map-tools">
        <div className="tool-group">
          <button
            onClick={() => setZoom((z) => Math.min(3, z + 0.2))}
            title="Zoom in"
            aria-label="Zoom in"
          >
            <Plus size={17} />
          </button>
          <button
            onClick={() => setZoom((z) => Math.max(0.7, z - 0.2))}
            title="Zoom out"
            aria-label="Zoom out"
          >
            <Minus size={17} />
          </button>
        </div>
        <button onClick={reset} title="Fit scenario" aria-label="Fit scenario">
          <LocateFixed size={17} />
        </button>
        <button
          onClick={() => setFullscreen(!fullscreen)}
          title="Toggle fullscreen"
          aria-label="Toggle fullscreen"
        >
          {fullscreen ? <Minimize size={17} /> : <Maximize size={17} />}
        </button>
        <button
          className={layerPanel ? "active" : ""}
          onClick={() => setLayerPanel(!layerPanel)}
          title="Map layers"
          aria-label="Map layers"
        >
          <Layers size={17} />
        </button>
      </div>
      {layerPanel && (
        <aside className="layer-panel">
          <header>
            <Layers size={13} />
            <b>MAP LAYERS</b>
            <span>LOCAL</span>
          </header>
          {Object.entries(layers).map(([k, v]) => (
            <button key={k} onClick={() => setLayers({ ...layers, [k]: !v })}>
              <span>{k}</span>
              <i className={"toggle " + (v ? "on" : "")}>{v ? "ON" : "OFF"}</i>
            </button>
          ))}
          <button
            className={"road-edit " + (roadEdit ? "active" : "")}
            onClick={() => setRoadEdit(!roadEdit)}
          >
            {roadEdit ? "Finish editing roads" : "Edit road restrictions"}
          </button>
        </aside>
      )}
      {clusterPopup.length > 0 && (
        <aside className="map-cluster-popup">
          <header>
            <b>{clusterPopup.length} incidents at this location</b>
            <button
              className="icon-btn"
              onClick={() => setClusterPopup([])}
              aria-label="Close incident cluster"
            >
              <X size={13} />
            </button>
          </header>
          {clusterPopup.map((i) => (
            <button
              key={i.id}
              onClick={() => {
                onSelect(i);
                setClusterPopup([]);
              }}
            >
              <span>{i.type}</span>
              <Badge tone={i.severity === "CRITICAL" ? "red" : "cyan"}>
                {i.severity}
              </Badge>
            </button>
          ))}
        </aside>
      )}
      <div className="map-bottom">
        <div className="map-legend">
          <span>
            <i style={{ background: "#ff5369" }} />
            Critical
          </span>
          <span>
            <i style={{ background: "#f7ae4d" }} />
            High
          </span>
          <span>
            <i style={{ background: "#42c8e9" }} />
            Moderate
          </span>
          <span>
            <i style={{ background: "#19b593" }} />
            Responder
          </span>
        </div>
        <div className="scale">
          2 km <span />
        </div>
      </div>
      <div className="map-attribution">
        <Navigation size={11} /> ResQ local map · Synthetic geography · Scroll
        to zoom
      </div>
    </section>
  );
}
