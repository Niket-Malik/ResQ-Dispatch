import { useState, useEffect, useRef } from "react";
import { X, LoaderCircle, AlertTriangle } from "lucide-react";
export type RecordData = Record<string, any>;
export async function api(path: string, body?: any, method?: string) {
  const r = await fetch("/api" + path, {
    credentials: "include",
    method: method || (body ? "POST" : "GET"),
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) {
    let e = await r.json().catch(() => ({ detail: r.statusText }));
    const error = new Error(
      typeof e.detail === "string" ? e.detail : JSON.stringify(e.detail || e),
    );
    (error as any).status = r.status;
    throw error;
  }
  return r.status === 204 ? {} : r.json();
}
export const label = (x: any) =>
  String(x ?? "—")
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
export const time = (x: any) =>
  x
    ? new Date(x).toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
export function Badge({
  children,
  tone = "muted",
}: {
  children: any;
  tone?: string;
}) {
  return <span className={"badge " + tone}>{children}</span>;
}
export function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: any;
  wide?: boolean;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    dialogRef.current
      ?.querySelector<HTMLElement>("input,select,textarea,button")
      ?.focus();
    return () => previous?.focus();
  }, []);
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={"modal " + (wide ? "wide" : "")}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
          if (e.key === "Tab") {
            const controls = Array.from(
              dialogRef.current?.querySelectorAll<HTMLElement>(
                "button:not([disabled]),input,select,textarea,a[href]",
              ) || [],
            );
            if (e.shiftKey && document.activeElement === controls[0]) {
              e.preventDefault();
              controls.at(-1)?.focus();
            } else if (
              !e.shiftKey &&
              document.activeElement === controls.at(-1)
            ) {
              e.preventDefault();
              controls[0]?.focus();
            }
          }
        }}
      >
        <header>
          <h2>{title}</h2>
          <button
            className="icon-btn"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
export function Empty({ children }: { children: any }) {
  return (
    <div className="empty">
      <AlertTriangle size={24} />
      <p>{children}</p>
    </div>
  );
}
export function Submit({
  children,
  busy = false,
}: {
  children: any;
  busy?: boolean;
}) {
  return (
    <button className="primary" disabled={busy} type="submit">
      {busy ? <LoaderCircle className="spin" size={15} /> : null}
      {children}
    </button>
  );
}
export function Field({
  label: caption,
  children,
}: {
  label: string;
  children: any;
}) {
  return (
    <label className="field">
      <span>{caption}</span>
      {children}
    </label>
  );
}
export function JsonRun({
  initial,
  onRun,
}: {
  initial: any;
  onRun: (v: any) => Promise<any>;
}) {
  const [input, setInput] = useState(JSON.stringify(initial, null, 2)),
    [result, setResult] = useState<any>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <>
      <textarea
        className="code-input"
        aria-label="Algorithm input JSON"
        value={input}
        onChange={(e) => setInput(e.target.value)}
      />
      <button
        className="primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            setResult(await onRun(JSON.parse(input)));
          } catch (e: any) {
            setError(e.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Computing…" : "Run C++ engine"}
      </button>
      {error && <p className="error">{error}</p>}
      {result && (
        <pre className="result-json" tabIndex={0} role="region" aria-label="JSON result">{JSON.stringify(result, null, 2)}</pre>
      )}
    </>
  );
}
