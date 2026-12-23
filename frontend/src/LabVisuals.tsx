import { Badge, label } from "./lib";
import type { RecordData } from "./lib";
export default function LabVisuals({
  lab,
  result,
}: {
  lab: string;
  result: RecordData;
}) {
  if (!result) return null;
  const graph = result.graph || {},
    vertices = Array.from(
      new Set([
        ...Object.keys(graph),
        ...Object.values(graph).flat().map(String),
      ]),
    ),
    position = (v: string) => {
      const i = vertices.indexOf(v),
        a = (i / Math.max(1, vertices.length)) * Math.PI * 2 - Math.PI / 2;
      return { x: 300 + Math.cos(a) * 190, y: 150 + Math.sin(a) * 110 };
    };
  return (
    <div className="panel algorithm-visual">
      <div className="panel-title">
        <h3>Computed {label(lab)} result</h3>
        <span>
          {result.engine} · {Number(result.execution_ms || 0).toFixed(3)} ms
          execution
        </span>
      </div>
      {lab === "Banker safety" && (
        <>
          <Badge tone={result.safe ? "green" : "red"}>
            {result.safe ? "SAFE STATE" : "UNSAFE STATE"}
          </Badge>
          <div className="sequence">
            {(result.safe_sequence || []).map((v: any) => (
              <span key={v}>P{v}</span>
            ))}
          </div>
          <p className="subtle">{result.reason}</p>
          <div className="matrix-grid">
            {[
              ["Allocation", result.allocation],
              ["Remaining need", result.need],
              ["Available", [result.available]],
            ].map(([caption, matrix]: any) => (
              <div key={caption}>
                <h3>{caption}</h3>
                <table>
                  <tbody>
                    {(matrix || []).map((row: any[], i: number) => (
                      <tr key={i}>
                        {row.map((v, j) => (
                          <td key={j}>{v}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        </>
      )}
      {lab === "Deadlock" && (
        <>
          <Badge tone={result.deadlocked ? "red" : "green"}>
            {result.deadlocked
              ? "DEPENDENCY CYCLE DETECTED"
              : "NO CYCLE DETECTED"}
          </Badge>
          <svg viewBox="0 0 600 300" className="deadlock-graph">
            <defs>
              <marker
                id="computed-arrow"
                markerWidth="7"
                markerHeight="7"
                refX="7"
                refY="3.5"
                orient="auto"
              >
                <path d="M0 0L7 3.5L0 7Z" fill="#f27787" />
              </marker>
            </defs>
            {Object.entries(graph).flatMap(([a, edges]: any) =>
              (edges || []).map((b: any) => {
                const p = position(a),
                  q = position(String(b)),
                  dx = q.x - p.x,
                  dy = q.y - p.y,
                  d = Math.max(1, Math.hypot(dx, dy));
                return (
                  <line
                    key={a + "-" + b}
                    x1={p.x + (dx / d) * 27}
                    y1={p.y + (dy / d) * 27}
                    x2={q.x - (dx / d) * 28}
                    y2={q.y - (dy / d) * 28}
                    stroke="#f27787"
                    strokeWidth="2"
                    markerEnd="url(#computed-arrow)"
                  />
                );
              }),
            )}
            {vertices.map((n) => {
              const p = position(n);
              return (
                <g key={n}>
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r="24"
                    fill="#1d3445"
                    stroke={
                      result.blocked_tasks?.includes(n) ? "#f27787" : "#57dbe0"
                    }
                  />
                  <text
                    x={p.x}
                    y={p.y + 5}
                    textAnchor="middle"
                    fill="#d9ecf4"
                    fontSize="12"
                  >
                    {n}
                  </text>
                </g>
              );
            })}
          </svg>
          <p className="subtle">
            Detected cycle: {(result.cycle || []).join(" → ") || "None"}. The
            graph is calculated from the submitted dependencies. Recovery
            affects only the simulated model.
          </p>
          {result.recovery && (
            <pre className="result-json" tabIndex={0} role="region" aria-label="JSON result">
              {JSON.stringify(result.recovery, null, 2)}
            </pre>
          )}
        </>
      )}
      {lab === "Memory allocation" && (
        <>
          <div className="allocation-blocks">
            {(result.remaining || []).map((v: any, i: number) => {
              const allocated = (result.placements || [])
                .filter((p: any) => p.shelter === i)
                .reduce((s: number, p: any) => s + p.quantity, 0);
              return (
                <div key={i}>
                  <span>Block {i + 1}</span>
                  <div>
                    <i
                      style={{
                        height:
                          (allocated + v
                            ? (allocated / (allocated + v)) * 100
                            : 0) + "%",
                      }}
                    />
                  </div>
                  <b>
                    {allocated} used / {v} free
                  </b>
                </div>
              );
            })}
          </div>
          <div className="tag-row">
            <Badge tone="green">{result.used_capacity} placed</Badge>
            <Badge tone="amber">
              {result.unallocated?.length || 0} unallocated groups
            </Badge>
            <Badge>
              {Number(result.external_fragmentation || 0).toFixed(3)}{" "}
              fragmentation ratio
            </Badge>
          </div>
          <p className="subtle">
            Free capacity is usable space. This bin model does not replace
            facility and accessibility checks used by the shelter module.
          </p>
        </>
      )}
      {lab === "Disk scheduling" && (
        <>
          <h3>Total head movement: {result.total_movement} cylinders</h3>
          <div className="sequence">
            {(result.path || result.order || []).map((v: any, i: number) => (
              <span key={i}>{v}</span>
            ))}
          </div>
          <p className="subtle">
            The sequence includes boundary and wrap movement where required.
            This one-dimensional model is separate from road routing.
          </p>
        </>
      )}
      {lab === "Synchronization" && (
        <>
          <div className="tag-row">
            <Badge tone={result.exactly_once ? "green" : "red"}>
              {result.exactly_once
                ? "Exactly-once processing verified"
                : "Invariant failure"}
            </Badge>
            <Badge tone={result.violations === 0 ? "green" : "red"}>
              {result.violations} violations
            </Badge>
            <Badge>{result.completed} completed</Badge>
            <Badge>{result.cancelled} cancelled</Badge>
          </div>
          <p className="subtle">
            {result.implementation}. Peak simultaneous allocations:{" "}
            {result.peak_allocations}. Resources released:{" "}
            {String(result.resources_released)}.
          </p>
          <div className="thread-log">
            {(result.activity || []).slice(-60).map((a: any, i: number) => (
              <p key={i}>{typeof a === "string" ? a : JSON.stringify(a)}</p>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
