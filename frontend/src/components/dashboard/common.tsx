"use client";
import { AlertTriangle, Boxes, Cloud, Cpu, Lock, Network, Server, WifiOff, Workflow } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge, ErrorBox } from "@/components/ui";
import { cn } from "@/lib/format";
import { isForbidden, isMachineKind } from "./fleet";

/** Shown instead of a widget when the API answers HTTP 403 (role not allowed). */
export function Forbidden({ what, className }: { what: string; className?: string }) {
  return (
    <div role="status" className={cn("flex items-start gap-2 rounded-lg border border-ink-600 bg-ink-900/60 p-3 text-sm text-slate-300", className)}>
      <Lock size={16} className="mt-0.5 shrink-0 text-slate-400" />
      <span>Your role cannot view {what}. Ask an administrator for a role with access (for example the analyst role for security data).</span>
    </div>
  );
}

/** Error box that turns 403 into the friendly "your role cannot view this" message. */
export function QueryError({ error, what, retry }: { error: unknown; what: string; retry?: () => void }) {
  if (isForbidden(error)) return <Forbidden what={what} />;
  return <ErrorBox error={error} retry={retry} />;
}

export function OfflineNotice({ online, status, pollError }: { online: boolean; status: string; pollError?: boolean }) {
  if (online && !pollError) return null;
  return (
    <div role="status" className="mb-4 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
      <WifiOff size={16} className="mt-0.5 shrink-0" />
      <span>
        {!online ? (
          <>
            <b>Offline – showing last known data.</b> The live connection is {status === "connecting" ? "being established" : "down"}; values are refreshed from the API every few seconds and reconnection is retried automatically.
          </>
        ) : (
          <>
            <b>Could not refresh from the API.</b> The values shown may be stale.
          </>
        )}
      </span>
    </div>
  );
}

export function KindIcon({ kind, size = 14, className }: { kind: string; size?: number; className?: string }) {
  const Icon = isMachineKind(kind) ? Cpu : kind === "plc" ? Workflow : kind === "network" ? Network : kind === "server" ? Server : kind === "cloud" ? Cloud : Boxes;
  return <Icon size={size} className={className} aria-hidden="true" />;
}

/** Criticality 1..5 as "n/5" with dots (text is the primary signal). */
export function Criticality({ value, compact }: { value: number; compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5" title={`Criticality ${value} of 5 (used to weight maintenance priority and risk)`}>
      <span className={cn("gap-0.5", compact ? "hidden" : "flex")} aria-hidden="true">
        {[1, 2, 3, 4, 5].map((i) => (
          <span key={i} className={cn("h-1.5 w-1.5 rounded-full", i <= value ? "bg-amber-400" : "bg-ink-600")} />
        ))}
      </span>
      <span className="text-xs text-slate-300">{value}/5</span>
    </span>
  );
}

/** Security activity level 0..1 (decays ~3 min after the last security event on the asset). Text + colour. */
export function SecurityLevel({ level }: { level: number }) {
  if (level < 0.05) return <Badge tone="slate">quiet</Badge>;
  const tone = level >= 0.6 ? "bad" : level >= 0.25 ? "sec" : "slate";
  return <Badge tone={tone}>{level >= 0.6 ? "high" : level >= 0.25 ? "elevated" : "low"} · {level.toFixed(2)}</Badge>;
}

export function ZoneBadge({ zone }: { zone: string }) {
  return <span className="rounded bg-ink-800 px-1.5 py-0.5 text-[11px] text-slate-300">{zone}</span>;
}

export function AlarmTag({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold uppercase text-rose-300 ring-1 ring-inset ring-rose-500/30">
      <AlertTriangle size={11} aria-hidden="true" /> alarm
    </span>
  );
}

/** Link to an asset detail page (works for every asset kind, unlike the shared AssetLink which only links machines). */
export function AssetRef({ id, name, className }: { id: string; name?: string; className?: string }) {
  return (
    <Link href={`/app/machines/${encodeURIComponent(id)}`} className={cn("hover:text-white hover:underline", className)}>
      <span className="font-mono text-xs">{id}</span>
      {name && <span className="ml-1.5 text-slate-400">{name}</span>}
    </Link>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">{children}</h2>
      {aside}
    </div>
  );
}

const HISTORY_SLOTS = 120;
/**
 * Tiny SVG trend of the anomaly score (fixed 0..1 scale so a flat healthy line is not auto-zoomed into noise). The last 2 minutes
 * of the live buffer are right-aligned; gaps = machine not scored (warming up / not running). Dashed lines: 0.5 operating threshold and 0.8 alarm cut.
 */
export function ScoreSpark({ values, className }: { values: (number | null)[]; className?: string }) {
  const W = 100;
  const H = 28;
  const x = (i: number) => ((i + HISTORY_SLOTS - values.length) / (HISTORY_SLOTS - 1)) * W;
  const y = (v: number) => H - 2 - Math.max(0, Math.min(1, v)) * (H - 4);
  const segs: string[] = [];
  let cur: string[] = [];
  values.forEach((v, i) => {
    if (v === null || v === undefined) {
      if (cur.length) segs.push(cur.join(" "));
      cur = [];
    } else cur.push(`${x(i).toFixed(2)},${y(v).toFixed(2)}`);
  });
  if (cur.length) segs.push(cur.join(" "));
  const last = [...values].reverse().find((v) => v !== null && v !== undefined) ?? 0;
  const stroke = last >= 0.8 ? "#fb7185" : last >= 0.5 ? "#f59e0b" : "#38bdf8";
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={cn("h-7 w-full", className)} role="img" aria-label="Anomaly score, last 2 minutes">
      <line x1="0" x2={W} y1={y(0.8)} y2={y(0.8)} stroke="#fb7185" strokeOpacity="0.35" strokeDasharray="2 3" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      <line x1="0" x2={W} y1={y(0.5)} y2={y(0.5)} stroke="#f59e0b" strokeOpacity="0.3" strokeDasharray="2 3" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      {segs.map((s, i) => (
        <polyline key={i} points={s} fill="none" stroke={stroke} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}
