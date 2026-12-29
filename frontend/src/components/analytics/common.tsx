"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Lock, X } from "lucide-react";
import { Badge, Button, ErrorBox, Spinner } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { cn, fmtNum } from "@/lib/format";
import type { FetchState } from "@/lib/hooks";

export const isForbidden = (e: unknown): boolean => e instanceof ApiError && e.status === 403;

/** Graceful "your role cannot view this" message for HTTP 403 responses. */
export function Forbidden({ what, error }: { what: string; error?: unknown }) {
  const detail = error instanceof Error ? error.message : null;
  return (
    <div role="status" className="flex items-start gap-3 rounded-lg border border-ink-600 bg-ink-900/60 p-4 text-sm text-slate-300">
      <Lock size={16} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
      <div>
        <div className="font-medium text-slate-100">Your role cannot view {what}.</div>
        {detail && <div className="mt-0.5 text-xs text-slate-400">{detail}</div>}
      </div>
    </div>
  );
}

/** Loading / 403 / error / data renderer around a `useFetch` state. Keeps stale data visible when a refresh fails. */
export function FetchView<T>({ state, what, children }: { state: FetchState<T>; what: string; children: (data: T) => ReactNode }) {
  const { data, error, loading, reload } = state;
  if (!data) {
    if (error) return isForbidden(error) ? <Forbidden what={what} error={error} /> : <ErrorBox error={error} retry={reload} />;
    return loading ? <Spinner /> : null;
  }
  return (
    <>
      {error && !isForbidden(error) && <div className="mb-3"><ErrorBox error={new Error(`Refresh failed – showing the last data received. ${error.message}`)} retry={reload} /></div>}
      {children(data)}
    </>
  );
}

/** Tab state mirrored to `?tab=` (replaceState, no navigation) so a tab can be linked and reloaded. */
export function useTabParam<T extends string>(keys: readonly T[], initial: T): [T, (k: T) => void] {
  const [tab, setTab] = useState<T>(initial);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("tab");
    if (q && (keys as readonly string[]).includes(q)) setTab(q as T);
  }, [keys]);
  const set = useCallback((k: T) => {
    setTab(k);
    const u = new URL(window.location.href);
    u.searchParams.set("tab", k);
    window.history.replaceState(null, "", u);
  }, []);
  return [tab, set];
}

export function TabPanel({ id, children }: { id: string; children: ReactNode }) {
  return <div role="tabpanel" aria-label={id} className="mt-4 space-y-4">{children}</div>;
}

/** Horizontal value bar (0..max) with an optional marker; numeric value is always printed next to it (colour is never the only cue). */
export function ValueBar({ value, max = 1, tone = "brand", marker, label, className }: { value: number | null | undefined; max?: number; tone?: "brand" | "ok" | "warn" | "bad" | "slate"; marker?: number; label?: string; className?: string }) {
  const v = value ?? 0;
  const color = { brand: "bg-sky-400", ok: "bg-emerald-400", warn: "bg-amber-400", bad: "bg-rose-400", slate: "bg-slate-500" }[tone];
  return (
    <div className={cn("relative h-2 w-full overflow-hidden rounded-full bg-ink-700", className)} role="meter" aria-label={label} aria-valuenow={Number(v.toFixed(3))} aria-valuemin={0} aria-valuemax={max}>
      <div className={cn("h-full rounded-full", color)} style={{ width: `${Math.max(0, Math.min(100, (v / max) * 100))}%` }} />
      {marker !== undefined && <div className="absolute inset-y-0 w-0.5 bg-white/80" style={{ left: `${Math.max(0, Math.min(100, (marker / max) * 100))}%` }} title={`marker ${marker}`} />}
    </div>
  );
}

export const bandTone = (band: string | null | undefined): "ok" | "warn" | "bad" | "slate" => (band === "high" ? "bad" : band === "medium" ? "warn" : band === "low" ? "ok" : "slate");

/** Modal dialog on the native <dialog> element: focus trap, Escape to close, inert background. Content is mounted only while open. */
export function Dialog({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  const tid = `dlg-${title.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <dialog
      ref={ref}
      aria-labelledby={tid}
      onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className={cn("m-auto max-h-[90vh] w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl border border-ink-600 bg-ink-850 p-0 text-slate-100 shadow-2xl backdrop:bg-black/70", wide ? "max-w-2xl" : "max-w-lg")}
    >
      {open && (
        <div>
          <div className="flex items-start justify-between gap-3 border-b border-ink-700 px-4 py-3">
            <h2 id={tid} className="text-base font-semibold text-white">{title}</h2>
            <button onClick={onClose} aria-label="Close dialog" className="rounded p-1 text-slate-400 hover:bg-ink-800 hover:text-white"><X size={16} /></button>
          </div>
          <div className="space-y-3 px-4 py-4 text-sm text-slate-300">{children}</div>
          {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-ink-700 px-4 py-3">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

export function CancelButton({ onClick, children = "Cancel" }: { onClick: () => void; children?: ReactNode }) {
  return <Button variant="secondary" size="md" onClick={onClick} autoFocus>{children}</Button>;
}

/** Small "label  value" grid used in several cards. */
export function KV({ items, cols = 2 }: { items: { k: string; v: ReactNode }[]; cols?: 2 | 3 | 4 }) {
  const c = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4" }[cols];
  return (
    <dl className={cn("grid grid-cols-1 gap-x-6 gap-y-2 text-sm", c)}>
      {items.map((i) => (
        <div key={i.k} className="flex items-baseline justify-between gap-3 border-b border-ink-700/50 pb-1">
          <dt className="text-slate-400">{i.k}</dt>
          <dd className="text-right tabular-nums text-slate-100">{i.v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Note({ tone = "info", children, className }: { tone?: "info" | "warn" | "sim"; children: ReactNode; className?: string }) {
  const t = {
    info: "border-sky-500/25 bg-sky-500/5 text-sky-100/90",
    warn: "border-amber-500/30 bg-amber-500/5 text-amber-100/90",
    sim: "border-amber-400/30 bg-amber-400/5 text-amber-100/90",
  }[tone];
  return <div className={cn("rounded-lg border px-3 py-2 text-xs leading-relaxed", t, className)}>{children}</div>;
}

export const FEATURE_LABEL: Record<string, string> = {
  air_temp_k: "Air temperature (K)",
  process_temp_k: "Process temperature (K)",
  rpm: "Rotational speed (rpm)",
  torque_nm: "Torque (Nm)",
  tool_wear_min: "Tool wear (min)",
  temp_diff_k: "Process − air temperature (K)",
  power_w: "Mechanical power (W)",
  wear_torque: "Tool wear × torque (min·Nm)",
  type_L: "Product type L",
  type_M: "Product type M",
  type_H: "Product type H",
  temp_rise_ratio: "Temperature rise ÷ rated",
  humidity_pct: "Humidity (%)",
  vibration_ratio: "Vibration ÷ rated",
  pressure_ratio: "Pressure ÷ rated",
  rpm_ratio: "Speed ÷ rated",
  torque_ratio: "Torque ÷ rated",
  energy_ratio: "Energy ÷ rated",
  energy_per_rpm_ratio: "Energy per speed ÷ rated",
};
export const featureLabel = (f: string) => FEATURE_LABEL[f] ?? f;

export const statusBadge = (status: string) => {
  const tone = ({ stable: "ok", moderate: "warn", significant: "bad", completed: "ok", candidate_ready: "ok", gate_failed: "warn", failed: "bad", running: "brand", queued: "brand", scheduled: "brand", in_progress: "warn", cancelled: "slate" } as const)[status as "stable"] ?? "slate";
  return <Badge tone={tone}>{status.replace(/_/g, " ")}</Badge>;
};

export const fmtMs = (v: number | null | undefined) => (v === null || v === undefined ? "–" : `${fmtNum(v, v < 10 ? 2 : 1)} ms`);

export function fmtDuration(s: number): string {
  if (s < 90) return `${Math.round(s)} s`;
  if (s < 5400) return `${Math.round(s / 60)} min`;
  if (s < 172800) return `${(s / 3600).toFixed(1)} h`;
  return `${(s / 86400).toFixed(1)} d`;
}

/** Compact list of horizontal bars (label, value, optional note). Values are always printed. */
export function HBars({ items, max, tone = "brand", format = (v: number) => fmtNum(v, 0), empty = "No data.", wide }: { items: { label: ReactNode; title?: string; value: number; note?: ReactNode; tone?: "brand" | "ok" | "warn" | "bad" | "slate" }[]; max?: number; tone?: "brand" | "ok" | "warn" | "bad" | "slate"; format?: (v: number) => string; empty?: string; wide?: boolean }) {
  if (!items.length) return <div className="text-sm text-slate-500">{empty}</div>;
  const m = max ?? Math.max(...items.map((i) => i.value), 1e-9);
  return (
    <ul className="space-y-1.5">
      {items.map((i, idx) => (
        <li key={idx} className={cn("grid items-center gap-3 text-xs", wide ? "grid-cols-[minmax(0,10rem)_1fr_auto] sm:grid-cols-[minmax(0,17rem)_1fr_auto]" : "grid-cols-[minmax(0,9rem)_1fr_auto] sm:grid-cols-[minmax(0,12rem)_1fr_auto]")}>
          <span className="truncate text-slate-300" title={i.title ?? (typeof i.label === "string" ? i.label : undefined)}>{i.label}</span>
          <ValueBar value={i.value} max={m} tone={i.tone ?? tone} label={typeof i.label === "string" ? i.label : undefined} />
          <span className="min-w-12 text-right tabular-nums text-slate-100">{format(i.value)}{i.note && <span className="ml-1 text-slate-500">{i.note}</span>}</span>
        </li>
      ))}
    </ul>
  );
}
