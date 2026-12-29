"use client";
import { ExternalLink, Lock } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge, Card, PageHeader } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/format";
import type { Technique } from "./types";

export const SEVERITY_RANK: Record<string, number> = { info: 0, low: 1, medium: 2, high: 3, critical: 4 };
/** severity colours for charts / bars (never the only cue: always paired with a label) */
export const SEV_COLOR: Record<string, string> = { info: "#64748b", low: "#38bdf8", medium: "#f59e0b", high: "#fb923c", critical: "#fb7185" };
export const SOURCES = ["auth", "config", "ot", "network", "cloud"] as const;
export const SOURCE_LABEL: Record<string, string> = { auth: "Authentication", config: "Configuration", ot: "OT / control", network: "Network", cloud: "Cloud" };

export const isForbidden = (e: unknown) => e instanceof ApiError && e.status === 403;

/** Public ATT&CK page for a technique id (Enterprise T1xxx and ICS T0xxx both live under /techniques/). */
export const techniqueUrl = (id: string) => `https://attack.mitre.org/techniques/${id}/`;

export function TechniqueChip({ t, withName = false }: { t: Pick<Technique, "id" | "name" | "matrix">; withName?: boolean }) {
  return (
    <a
      href={techniqueUrl(t.id)}
      target="_blank"
      rel="noopener noreferrer"
      title={`${t.id} ${t.name} (${t.matrix === "ics" ? "ATT&CK for ICS" : "ATT&CK Enterprise"}) – opens attack.mitre.org`}
      className="inline-flex items-center gap-1 rounded-md bg-violet-500/10 px-1.5 py-0.5 font-mono text-[11px] text-violet-200 ring-1 ring-inset ring-violet-400/25 hover:bg-violet-500/20"
    >
      {t.id}
      {withName && <span className="font-sans text-slate-300">{t.name}</span>}
      <ExternalLink size={10} aria-hidden="true" className="opacity-60" />
    </a>
  );
}

export function SourceBadge({ source }: { source: string }) {
  return <Badge tone="slate">{SOURCE_LABEL[source] ?? source}</Badge>;
}

export interface OriginInfo {
  label: string;
  short: string;
  tone: "brand" | "warn" | "slate";
  text: string;
}
/** What `origin` means. Both kinds are synthetic – neither is real plant traffic. */
export function originInfo(origin: string): OriginInfo {
  if (origin.startsWith("dataset_replay")) {
    return {
      label: "Dataset replay (KDD Cup 1999)",
      short: "KDD99 replay",
      tone: "brand",
      text: "A connection record from the public KDD Cup 1999 benchmark, replayed as network traffic on a simulated asset. No real traffic is involved.",
    };
  }
  return { label: "Simulated event", short: "Simulated", tone: "warn", text: "Generated inside AEGISTWIN by the event simulator or a Simulation Lab scenario. Nothing came from a real system." };
}
export function OriginBadge({ origin }: { origin: string }) {
  const o = originInfo(origin);
  return (
    <Badge tone={o.tone} className="whitespace-nowrap">
      {o.short}
    </Badge>
  );
}

export interface DetectorInfo {
  kind: "rule" | "model" | "baseline" | "audit" | "none";
  label: string;
  note: string;
  ruleId?: string;
}
/** Decode the `detector` string so analysts can see which signal raised an event and how much to trust it. */
export function detectorInfo(detector: string): DetectorInfo {
  if (detector.startsWith("rule:")) {
    const ruleId = detector.slice(5);
    return { kind: "rule", label: `Rule ${ruleId}`, ruleId, note: "Deterministic detection rule (documented in the rules catalogue)." };
  }
  if (detector.startsWith("model:cyber_event_classifier")) {
    return {
      kind: "model",
      label: "ML network classifier",
      note: "Model trained on the public KDD Cup 1999 benchmark; its records are replayed as network traffic on simulated assets. Labels such as DOS/PROBE are the benchmark's categories, not verified attacks.",
    };
  }
  if (detector.startsWith("model:auth_anomaly_detector")) {
    return {
      kind: "model",
      label: "ML authentication anomaly detector",
      note: "Isolation Forest trained on simulated benign login logs. It scores how unusual a login looks; it cannot tell intent.",
    };
  }
  if (detector.startsWith("model:")) return { kind: "model", label: detector.slice(6), note: "Machine-learning model output." };
  if (detector.startsWith("baseline:")) return { kind: "baseline", label: "Statistical baseline (EWMA z-score)", note: "Compares cloud egress with a rolling baseline learned from normal data." };
  if (detector === "audit-log") return { kind: "audit", label: "Audit-log record", note: "Recorded from the (simulated) audit log; no detector scored it." };
  return { kind: "none", label: detector === "none" ? "No detector flagged it" : detector, note: "" };
}

export function Pct({ v }: { v: number | null | undefined }) {
  return <span className="tabular-nums">{v === null || v === undefined ? "–" : `${Math.round(v * 100)}%`}</span>;
}

/** Shown on HTTP 403 or when the role lacks the permission. */
export function Denied({ title, children, needs }: { title: ReactNode; children?: ReactNode; needs?: string }) {
  const { user, can } = useAuth();
  return (
    <div>
      <PageHeader title={title} />
      <Card>
        <div className="flex items-start gap-3">
          <span className="mt-0.5 rounded-lg bg-violet-500/10 p-2 text-violet-300" aria-hidden="true">
            <Lock size={18} />
          </span>
          <div className="space-y-2 text-sm text-slate-300">
            <p className="font-medium text-white">Your role cannot view this page.</p>
            <p>
              You are signed in as <b className="text-slate-100">{user?.name ?? "–"}</b> with the <b className="text-slate-100">{user?.role ?? "–"}</b> role{needs ? <>, which does not include the <code className="rounded bg-ink-800 px-1 text-xs">{needs}</code> permission</> : null}.
            </p>
            {children}
            <p className="flex flex-wrap gap-3 pt-1 text-sm">
              {can("read:ops") && (
                <Link href="/app/dashboard" className="text-brand-300 underline">
                  Go to the dashboard
                </Link>
              )}
              {can("read:incident_summary") && (
                <Link href="/app/incidents" className="text-brand-300 underline">
                  View incident summaries
                </Link>
              )}
              <Link href="/app/settings" className="text-brand-300 underline">
                Account settings
              </Link>
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}

/** Small horizontal bar with a text value next to it. */
export function MiniBar({ value, max, color = "#a78bfa", label }: { value: number; max: number; color?: string; label?: string }) {
  const w = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0;
  return (
    <div className="flex items-center gap-2" role="img" aria-label={label ?? `${value}`}>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-700">
        <div className="h-full rounded-full" style={{ width: `${w}%`, background: color }} />
      </div>
    </div>
  );
}

export const humanize = (k: string) => k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
export { cn };
