"use client";
import { AlertTriangle, ShieldOff } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/format";
import { AssetPath } from "./parts";
import type { Breakdown, GraphNode, Hypothesis, Scores, TelemetryContext } from "./types";
import { clock, kindLabel, relSeconds } from "./util";

const UNITS: Record<string, string> = { temperature_c: "°C", vibration_mms: "mm/s", pressure_bar: "bar", rpm: "rpm", energy_kw: "kW", torque_nm: "N·m", humidity_pct: "%" };
const NAMES: Record<string, string> = { temperature_c: "Temperature", vibration_mms: "Vibration", pressure_bar: "Pressure", rpm: "Rotational speed", energy_kw: "Energy draw", torque_nm: "Torque", humidity_pct: "Humidity" };

const plausTone = (p: string) => (p === "high" ? "brand" : "slate");

/** Facts = what detectors/measurements reported (derived only from API fields). */
export function FactsPanel({ nodes, scores, breakdown, telemetry }: { nodes: GraphNode[]; scores: Scores; breakdown: Breakdown; telemetry?: TelemetryContext }) {
  const ops = nodes.filter((n) => n.domain === "operational");
  const secs = nodes.filter((n) => n.domain === "security");
  const t0 = nodes.length ? Math.min(...nodes.map((n) => n.ts)) : 0;
  const t1 = nodes.length ? Math.max(...nodes.map((n) => n.ts)) : 0;
  const assets = (ns: GraphNode[]) => [...new Set(ns.map((n) => n.asset_id))];
  const kinds = (ns: GraphNode[]) => [...new Set(ns.map((n) => kindLabel(n.kind).toLowerCase()))];
  const top = breakdown.link.top_cross_domain_edges[0];
  const moves = Object.entries(telemetry?.sensors ?? {})
    .filter(([, v]) => v.change_pct !== null && v.change_pct !== undefined && Math.abs(v.change_pct) >= 5)
    .sort((a, b) => Math.abs(b[1].change_pct ?? 0) - Math.abs(a[1].change_pct ?? 0))
    .slice(0, 3);
  return (
    <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3">
      <div className="flex items-center gap-2">
        <Badge tone="ok">Facts</Badge>
        <span className="text-xs text-slate-400">what the detectors and measurements reported (simulated data)</span>
      </div>
      <ul className="mt-2 space-y-1.5 text-sm text-slate-200">
        <li><b className="font-mono">{ops.length}</b> operational signal{ops.length === 1 ? "" : "s"}{ops.length ? <> ({kinds(ops).join(", ")}) on <span className="font-mono text-xs">{assets(ops).join(", ")}</span>; combined evidence score <b className="font-mono">{scores.operational.toFixed(2)}</b></> : <> – the machine models raised nothing in this cluster</>}.</li>
        <li><b className="font-mono">{secs.length}</b> security signal{secs.length === 1 ? "" : "s"}{secs.length ? <> ({kinds(secs).join(", ")}) on <span className="font-mono text-xs">{assets(secs).join(", ")}</span>; combined evidence score <b className="font-mono">{scores.security.toFixed(2)}</b></> : <> – no detector/rule fired in this cluster</>}.</li>
        {nodes.length > 0 && <li>Evidence spans <b className="font-mono">{relSeconds(t1 - t0).replace("+", "")}</b>, starting {clock(t0)}.</li>}
        {top ? (
          <li>Strongest operational↔security pair: <i>{top.a}</i> and <i>{top.b}</i>, {Math.abs(top.dt_seconds).toFixed(0)} s apart, asset path <AssetPath path={top.path} /> (link weight <b className="font-mono">{top.weight.toFixed(2)}</b>).</li>
        ) : (
          ops.length > 0 && secs.length > 0 && <li>No operational↔security pair passed the link threshold.</li>
        )}
        {moves.map(([k, v]) => (
          <li key={k}>{NAMES[k] ?? k} on <span className="font-mono text-xs">{telemetry?.asset_id}</span>: {v.before_mean?.toFixed(2)} → {v.during_mean?.toFixed(2)} {UNITS[k]} (<b className="font-mono">{(v.change_pct ?? 0) > 0 ? "+" : ""}{v.change_pct?.toFixed(1)}%</b> versus the pre-evidence baseline).</li>
        ))}
      </ul>
      <p className="mt-2 text-[11px] text-slate-500">Facts are observations, not conclusions: every detector has false positives, and all events here are simulated or replayed from public datasets.</p>
    </div>
  );
}

/** Hypotheses = interpretations; the coincidence alternative is always visible. */
export function HypothesesPanel({ hypotheses }: { hypotheses: Hypothesis[] }) {
  const hasCoincidence = hypotheses.some((h) => /coincide|independent/i.test(h.statement));
  return (
    <div className="rounded-lg border border-violet-400/25 bg-violet-400/5 p-3">
      <div className="flex items-center gap-2">
        <Badge tone="sec">Hypotheses</Badge>
        <span className="text-xs text-slate-400">interpretations that fit the facts – <b className="text-slate-200">not facts, not findings</b></span>
      </div>
      <ol className="mt-2 space-y-3">
        {hypotheses.map((h, i) => (
          <li key={i} className="rounded-lg border border-ink-700 bg-ink-900/60 p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="text-sm font-medium text-slate-100"><span className="mr-1.5 text-xs font-normal text-slate-500">Hypothesis {i + 1}</span>{h.statement}</p>
              <Badge tone={plausTone(h.plausibility)} className="shrink-0">plausibility: {h.plausibility}</Badge>
            </div>
            <div className="mt-2 grid gap-3 text-xs md:grid-cols-2">
              <div>
                <div className="mb-1 font-semibold text-emerald-300">Supporting evidence</div>
                <ul className="list-disc space-y-0.5 pl-4 text-slate-300">{h.supporting_evidence.length ? h.supporting_evidence.map((s, j) => <li key={j}>{s}</li>) : <li className="list-none text-slate-500">none</li>}</ul>
              </div>
              <div>
                <div className="mb-1 font-semibold text-rose-300">Contradicting / limiting evidence</div>
                <ul className="list-disc space-y-0.5 pl-4 text-slate-300">{h.evidence_against.length ? h.evidence_against.map((s, j) => <li key={j}>{s}</li>) : <li className="list-none text-slate-500">none</li>}</ul>
              </div>
            </div>
          </li>
        ))}
        {!hasCoincidence && (
          <li className="rounded-lg border border-dashed border-ink-600 bg-ink-900/40 p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="text-sm font-medium text-slate-100"><span className="mr-1.5 text-xs font-normal text-slate-500">Standing alternative</span>The signals are coincidental or have independent causes</p>
              <Badge className="shrink-0">not scored by the engine</Badge>
            </div>
            <p className="mt-1 text-xs text-slate-400">This alternative is never excluded by a correlation analysis. {hypotheses.length ? "Treat the hypotheses above as candidates to check, not as conclusions." : "No hypotheses were generated for this evidence."}</p>
          </li>
        )}
      </ol>
      <p className="mt-2 flex items-start gap-1.5 text-[11px] text-slate-500"><AlertTriangle size={12} className="mt-0.5 shrink-0" /> Plausibility is a heuristic rating derived from the scores; it is not a probability. Correlation shows association, not causation.</p>
    </div>
  );
}

export function ActionsPanel({ actions }: { actions: string[] }) {
  return (
    <div>
      <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">
        <ShieldOff size={16} className="mt-0.5 shrink-0" />
        <span><b>Nothing here is automatic.</b> These are safe, read-only investigation steps for a human. Containment (isolating a segment, disabling an account) is <b>NOT automatic</b>: in this product it can only be <b>simulated</b>, and in a real plant it would need explicit authorisation from the site security lead and plant operations.</span>
      </div>
      {actions.length === 0 ? <div className="text-xs text-slate-500">No recommended actions were generated.</div> : (
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-200">{actions.map((a, i) => <li key={i}>{a}</li>)}</ol>
      )}
    </div>
  );
}

export function CaveatsList({ caveats }: { caveats: string[] }) {
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm text-slate-300">
      {caveats.map((c, i) => <li key={i}>{c}</li>)}
    </ul>
  );
}

export function TelemetryTable({ ctx }: { ctx?: TelemetryContext }) {
  const rows = Object.entries(ctx?.sensors ?? {}).sort((a, b) => Math.abs(b[1].change_pct ?? 0) - Math.abs(a[1].change_pct ?? 0));
  if (!ctx || rows.length === 0) return <div className="rounded-lg border border-dashed border-ink-600 p-4 text-center text-sm text-slate-400">No telemetry context was stored with this incident (it is only available when the primary asset is a machine with enough history).</div>;
  return (
    <div>
      <p className="mb-2 text-xs text-slate-400">
        Asset <span className="font-mono text-slate-200">{ctx.asset_id ?? "–"}</span>: mean of each sensor in the {ctx.baseline_window_s ?? "–"} s <b>before</b> the first evidence ({ctx.baseline_samples ?? "–"} samples) versus <b>during</b> the evidence window ({ctx.evidence_window_samples ?? "–"} samples). Simulated telemetry.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead><tr className="border-b border-ink-700 text-xs uppercase tracking-wider text-slate-400"><th className="px-3 py-2 font-medium">Sensor</th><th className="px-3 py-2 text-right font-medium">Before (mean)</th><th className="px-3 py-2 text-right font-medium">During (mean)</th><th className="px-3 py-2 text-right font-medium">Change</th></tr></thead>
          <tbody className="divide-y divide-ink-700/60">
            {rows.map(([k, v]) => {
              const big = Math.abs(v.change_pct ?? 0) >= 10;
              return (
                <tr key={k}>
                  <td className="px-3 py-2">{NAMES[k] ?? k} <span className="text-xs text-slate-500">{UNITS[k] ? `(${UNITS[k]})` : ""}</span></td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{v.before_mean === null || v.before_mean === undefined ? "–" : v.before_mean.toFixed(2)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{v.during_mean === null || v.during_mean === undefined ? "–" : v.during_mean.toFixed(2)}</td>
                  <td className={cn("px-3 py-2 text-right font-mono tabular-nums", big ? "font-semibold text-amber-300" : "text-slate-300")}>{v.change_pct === null || v.change_pct === undefined ? "–" : `${big ? (v.change_pct > 0 ? "↑ " : "↓ ") : ""}${v.change_pct > 0 ? "+" : ""}${v.change_pct.toFixed(1)}%`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
