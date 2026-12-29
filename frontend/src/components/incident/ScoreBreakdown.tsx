"use client";
import { COLORS } from "@/components/charts";
import { ImpactBar, AssetPath } from "./parts";
import type { Breakdown, Contribution } from "./types";
import { fmt2, fmt3 } from "./util";

const th = "px-2 py-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400";

function ContribTable({ title, color, score, rows, note }: { title: string; color: string; score: number; rows: Contribution[]; note: string }) {
  const sorted = [...rows].sort((a, b) => b.impact - a.impact);
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <h4 className="text-xs font-semibold text-slate-200">{title}</h4>
        <span className="text-xs text-slate-400">score <b className="font-mono text-slate-100">{fmt3(score)}</b></span>
      </div>
      <p className="mb-1.5 text-[11px] text-slate-500">{note}</p>
      {sorted.length === 0 ? (
        <div className="rounded border border-dashed border-ink-600 p-2 text-xs text-slate-500">No evidence in this domain.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead><tr className="border-b border-ink-700"><th className={th}>Evidence</th><th className={th}>Asset</th><th className={`${th} text-right`}>Sev.</th><th className={`${th} text-right`}>Conf.</th><th className={th}>Impact</th></tr></thead>
            <tbody className="divide-y divide-ink-700/50">
              {sorted.map((c) => (
                <tr key={c.id}>
                  <td className="px-2 py-1.5 text-slate-200">{c.label}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 font-mono text-slate-300">{c.asset}</td>
                  <td className="px-2 py-1.5 text-right font-mono tabular-nums">{fmt2(c.severity)}</td>
                  <td className="px-2 py-1.5 text-right font-mono tabular-nums">{fmt2(c.confidence)}</td>
                  <td className="px-2 py-1.5"><ImpactBar value={c.impact} color={color} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Full, explainable breakdown of how scores and risk were computed (from `score_breakdown`). */
export function ScoreBreakdown({ b, risk, rule }: { b: Breakdown; risk: number; rule: string }) {
  const stepRisk = 100 * Math.min(1, b.base * b.synergy) * b.criticality.multiplier;
  const capped = rule.startsWith("R5") && stepRisk > 54;
  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-ink-700 bg-ink-900/60 p-3">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Formula (from the API)</div>
        <p className="mt-1 break-words font-mono text-xs leading-relaxed text-slate-200">{b.formula}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs text-slate-300">
          <span className="text-slate-400">this incident:</span>
          <span>100</span><span className="text-slate-500">×</span>
          <span title="noisyOR(op, sec), or max(op, sec) for inconclusive verdicts">min(1, {fmt3(b.base)} <span className="text-slate-500">base</span> × {fmt3(b.synergy)} <span className="text-slate-500">link synergy</span>)</span>
          <span className="text-slate-500">×</span>
          <span title={`criticality level ${b.criticality.level} of ${b.criticality.asset}`}>{fmt3(b.criticality.multiplier)} <span className="text-slate-500">criticality (level {b.criticality.level}, {b.criticality.asset})</span></span>
          <span className="text-slate-500">=</span>
          <span className="rounded bg-ink-700 px-1.5 py-0.5 text-slate-100">{stepRisk.toFixed(1)}</span>
          {capped && <span className="text-amber-300">→ capped at 54 (rule R5) → {risk.toFixed(1)}</span>}
        </div>
        <p className="mt-2 text-[11px] text-slate-500">Scores are heuristic evidence strengths in 0..1, combined with a noisy-OR (1 − Π(1 − impact)); they are not probabilities.</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <ContribTable title="Operational evidence" color={COLORS.ops} score={b.operational.score} rows={b.operational.contributions} note="Impact = severity × confidence of each operational signal." />
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[11px] text-slate-400">
            <dt>raw noisy-OR</dt><dd className="text-right font-mono text-slate-200">{fmt3(b.operational.raw_noisy_or)}</dd>
            <dt>history discount</dt><dd className="text-right font-mono text-slate-200">× {fmt3(b.operational.history_discount)} <span className="font-sans text-slate-500">({b.operational.prior_episodes_on_asset} earlier alarm episode{b.operational.prior_episodes_on_asset === 1 ? "" : "s"} on the primary asset)</span></dd>
          </dl>
        </div>
        <ContribTable title="Security evidence" color={COLORS.sec} score={b.security.score} rows={b.security.contributions} note="Near-duplicate events (same asset, source and type within 60 s) are merged into one burst first." />
      </div>

      <div>
        <div className="mb-1 flex items-baseline justify-between gap-2">
          <h4 className="text-xs font-semibold text-slate-200">Strongest cross-domain links</h4>
          <span className="text-xs text-slate-400">link strength = top weight = <b className="font-mono text-slate-100">{fmt3(b.link.strength)}</b></span>
        </div>
        <p className="mb-1.5 text-[11px] text-slate-500">weight = temporal × topology × type prior × confidence (×1.1 when the security signal comes first). It measures association in time, network/process topology and signal type; it does not establish a cause.</p>
        {b.link.top_cross_domain_edges.length === 0 ? (
          <div className="rounded border border-dashed border-ink-600 p-2 text-xs text-slate-500">No operational↔security link above the edge threshold: the two domains are not connected in this cluster.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b border-ink-700"><th className={th}>Operational ↔ security pair</th><th className={`${th} text-right`}>Δt</th><th className={`${th} text-right`}>Temporal</th><th className={`${th} text-right`}>Topology</th><th className={`${th} text-right`}>Type prior</th><th className={`${th} text-right`}>Conf.</th><th className={`${th} text-right`}>Weight</th><th className={th}>Asset path</th></tr></thead>
              <tbody className="divide-y divide-ink-700/50">
                {b.link.top_cross_domain_edges.map((e, i) => (
                  <tr key={i}>
                    <td className="px-2 py-1.5 text-slate-200">{e.a} <span className="text-slate-500">↔</span> {e.b}</td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-right font-mono tabular-nums">{e.dt_seconds >= 0 ? "+" : ""}{e.dt_seconds.toFixed(0)}s</td>
                    <td className="px-2 py-1.5 text-right font-mono tabular-nums">{fmt2(e.temporal)}</td>
                    <td className="px-2 py-1.5 text-right font-mono tabular-nums">{fmt2(e.topology)}</td>
                    <td className="px-2 py-1.5 text-right font-mono tabular-nums">{fmt2(e.type_prior)}</td>
                    <td className="px-2 py-1.5 text-right font-mono tabular-nums">{fmt2(e.confidence)}</td>
                    <td className="px-2 py-1.5 text-right font-mono font-semibold tabular-nums text-slate-100">{fmt3(e.weight)}</td>
                    <td className="px-2 py-1.5"><AssetPath path={e.path} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
