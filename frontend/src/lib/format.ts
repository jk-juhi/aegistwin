export const cn = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");

export function fmtNum(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "–";
  return v.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}
export const fmtPct = (v: number | null | undefined, digits = 0) => (v === null || v === undefined ? "–" : `${(v * 100).toFixed(digits)}%`);

/** epoch seconds (float) → local time string */
export function fmtTime(ts: number | string | null | undefined, withDate = false): string {
  if (ts === null || ts === undefined) return "–";
  const d = typeof ts === "number" ? new Date(ts * 1000) : new Date(ts);
  if (Number.isNaN(d.getTime())) return "–";
  return withDate ? d.toLocaleString() : d.toLocaleTimeString();
}

export function timeAgo(ts: number | string | null | undefined): string {
  if (ts === null || ts === undefined) return "–";
  const t = typeof ts === "number" ? ts * 1000 : new Date(ts).getTime();
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export const SEVERITY_ORDER = ["info", "low", "medium", "high", "critical"];
export const sevClass: Record<string, string> = {
  info: "bg-slate-500/15 text-slate-300 ring-slate-500/30",
  low: "bg-sky-500/15 text-sky-300 ring-sky-500/30",
  medium: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
  high: "bg-orange-500/15 text-orange-300 ring-orange-500/30",
  critical: "bg-rose-500/15 text-rose-300 ring-rose-500/30",
};
export const verdictLabel: Record<string, string> = {
  operational_issue: "Operational issue",
  possible_security_incident: "Possible security incident",
  inconclusive: "Inconclusive",
};
