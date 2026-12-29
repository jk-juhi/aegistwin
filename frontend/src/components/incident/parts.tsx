"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui";
import { cn, verdictLabel } from "@/lib/format";
import { COLORS } from "@/components/charts";
import { STATUS_TONE, VERDICT_TONE, statusLabel } from "./util";

export function VerdictBadge({ verdict, className }: { verdict: string; className?: string }) {
  return <Badge tone={VERDICT_TONE[verdict] ?? "slate"} className={cn("whitespace-nowrap", className)}>{verdictLabel[verdict] ?? verdict.replace(/_/g, " ")}</Badge>;
}

export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={STATUS_TONE[status] ?? "slate"}>{statusLabel(status)}</Badge>;
}

/** Labelled 0..1 meter (never colour-only: the number is always printed). */
export function ScoreMeter({ label, value, color, hint, title }: { label: string; value: number | null | undefined; color: string; hint?: ReactNode; title?: string }) {
  const v = Math.max(0, Math.min(1, value ?? 0));
  return (
    <div title={title}>
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-slate-300">{label}</span>
        <span className="font-mono tabular-nums text-slate-100">{value === null || value === undefined ? "–" : value.toFixed(2)}</span>
      </div>
      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-ink-700" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={1} aria-valuenow={Number(v.toFixed(2))}>
        <div className="h-full rounded-full" style={{ width: `${v * 100}%`, background: color }} />
      </div>
      {hint && <div className="mt-0.5 text-[11px] text-slate-500">{hint}</div>}
    </div>
  );
}

export function ScoreMeters({ operational, security, link, compact }: { operational: number; security: number; link: number; compact?: boolean }) {
  return (
    <div className={cn("grid gap-3", compact ? "grid-cols-1" : "sm:grid-cols-3")}>
      <ScoreMeter label="Operational evidence" value={operational} color={COLORS.ops} title="Noisy-OR of severity × confidence over operational evidence" />
      <ScoreMeter label="Security evidence" value={security} color={COLORS.sec} title="Noisy-OR of severity × confidence over security evidence" />
      <ScoreMeter label="Cross-domain link strength" value={link} color={COLORS.brand} title="Weight of the strongest operational↔security edge" />
    </div>
  );
}

/** Small impact bar (0..1) for contribution tables. */
export function ImpactBar({ value, color }: { value: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-ink-700"><div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, background: color }} /></div>
      <span className="font-mono text-xs tabular-nums text-slate-300">{value.toFixed(2)}</span>
    </div>
  );
}

/** Asset path chips: CNC-01 → PLC-01 → … */
export function AssetPath({ path }: { path: string[] }) {
  if (!path.length) return <span className="text-slate-500">–</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-xs">
      {path.map((p, i) => (
        <span key={`${p}-${i}`} className="inline-flex items-center gap-1">
          {i > 0 && <span aria-hidden className="text-slate-500">→</span>}
          <span className="rounded bg-ink-800 px-1.5 py-0.5 font-mono text-slate-200 ring-1 ring-ink-600">{p}</span>
        </span>
      ))}
    </span>
  );
}

/** Legend: shape + colour (operational = circle/amber, security = diamond/violet). */
export function DomainLegend({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400", className)}>
      <span className="inline-flex items-center gap-1.5"><svg width="12" height="12" aria-hidden><circle cx="6" cy="6" r="5" fill={COLORS.ops} /></svg> Operational (circle)</span>
      <span className="inline-flex items-center gap-1.5"><svg width="12" height="12" aria-hidden><rect x="2" y="2" width="8" height="8" transform="rotate(45 6 6)" fill={COLORS.sec} /></svg> Security (diamond)</span>
      <span className="inline-flex items-center gap-1.5">size = severity × confidence</span>
      <span className="inline-flex items-center gap-1.5">line thickness = edge weight</span>
    </div>
  );
}

/** Width of an element in px (ResizeObserver), so SVG text keeps its real size on narrow screens. */
export function useElementWidth<T extends HTMLElement>(fallback = 600): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(Math.max(200, Math.round(el.getBoundingClientRect().width)) || fallback);
    const ro = new ResizeObserver((entries) => {
      const cw = entries[0]?.contentRect.width;
      if (cw) setW(Math.max(200, Math.round(cw)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fallback]);
  return [ref, w];
}

export function Prop({ k, children }: { k: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-ink-700/40 py-1 text-xs last:border-0">
      <dt className="shrink-0 text-slate-400">{k}</dt>
      <dd className="min-w-0 break-words text-right text-slate-100">{children}</dd>
    </div>
  );
}
