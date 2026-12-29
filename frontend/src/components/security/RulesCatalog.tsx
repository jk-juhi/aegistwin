"use client";
import { Empty, SeverityBadge } from "@/components/ui";
import { TechniqueChip } from "./shared";
import type { RuleDef } from "./types";

/** Detection-rule catalogue. `hits` = alerts per rule id in the selected window (from /security/events?alerts_only). */
export function RulesCatalog({ rules, hits, windowLabel, highlight }: { rules: RuleDef[]; hits: Record<string, number> | null; windowLabel: string; highlight: string | null }) {
  if (!rules.length) return <Empty>No detection rules were returned by the API.</Empty>;
  return (
    <div className="space-y-3">
      <p className="text-xs leading-relaxed text-slate-400">
        Deterministic rules run next to the ML detectors, and every alert shows which one raised it. Thresholds are fixed in code and this demo only evaluates them on simulated data; the API publishes no per-rule false-positive rates, so none are shown. Treat a hit as a signal to review.
      </p>
      <ul className="grid gap-3 lg:grid-cols-2">
        {rules.map((r) => (
          <li key={r.id} id={`rule-${r.id}`} className={`rounded-xl border p-3 ${highlight === r.id ? "border-violet-400 bg-violet-500/10" : "border-ink-700 bg-ink-850/70"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-violet-200">{r.id}</span>
                <SeverityBadge severity={r.severity} />
              </div>
              <span className="text-[11px] tabular-nums text-slate-400">{hits ? `${hits[r.id] ?? 0} alert${(hits[r.id] ?? 0) === 1 ? "" : "s"} in last ${windowLabel}` : ""}</span>
            </div>
            <h3 className="mt-1.5 text-sm font-medium text-slate-100">{r.title}</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">{r.description}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {r.techniques.map((t) => (
                <TechniqueChip key={t.id} t={t} withName />
              ))}
            </div>
            {r.false_positive_notes && (
              <p className="mt-2 rounded-md bg-ink-800 p-2 text-xs text-slate-300">
                <b className="text-slate-100">False-positive notes: </b>
                {r.false_positive_notes}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
