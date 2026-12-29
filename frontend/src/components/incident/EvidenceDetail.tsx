"use client";
import { Badge } from "@/components/ui";
import { AssetLink } from "@/components/asset";
import { Prop } from "./parts";
import type { EvidenceItem, GraphNode } from "./types";
import { clock, impactOf, kindLabel, relSeconds, scenarioOf } from "./util";

/** Details of one evidence node (click a node in the graph/timeline). `item` carries `details` when the report has them. */
export function EvidenceDetail({ node, item, t0, detailsHidden }: { node: GraphNode; item?: EvidenceItem; t0: number; detailsHidden?: boolean }) {
  const d = item?.details;
  const scenario = scenarioOf(d);
  const feats = d?.contributing_features ?? [];
  const hiddenForRole = !!detailsHidden && node.domain === "security";
  return (
    <div className="space-y-3" aria-live="polite">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={node.domain === "operational" ? "ops" : "sec"}>{node.domain}</Badge>
          <Badge>{kindLabel(node.kind)}</Badge>
        </div>
        <h3 className="mt-2 text-sm font-semibold text-slate-100">{node.label}</h3>
      </div>
      <dl>
        <Prop k="Asset"><AssetLink id={node.asset_id} /></Prop>
        <Prop k="Time">{relSeconds(node.ts - t0)} <span className="text-slate-500">({clock(node.ts)})</span></Prop>
        <Prop k="Severity (0..1)"><span className="font-mono">{node.severity.toFixed(2)}</span></Prop>
        <Prop k="Confidence (0..1)"><span className="font-mono">{node.confidence.toFixed(2)}</span></Prop>
        <Prop k="Impact = severity × confidence"><span className="font-mono">{impactOf(node).toFixed(2)}</span></Prop>
        {d?.detector && <Prop k="Detector"><span className="font-mono">{String(d.detector)}</span></Prop>}
        {d?.classification && <Prop k="Classification"><span className="font-mono">{String(d.classification)}</span></Prop>}
        {typeof d?.event_count === "number" && d.event_count > 1 && <Prop k="Merged events">{d.event_count} (near-duplicates folded into one burst)</Prop>}
        {typeof d?.duration_s === "number" && <Prop k="Duration">{d.duration_s.toFixed(0)} s</Prop>}
        {d?.pattern_hint && <Prop k="Pattern resembles">{String(d.pattern_hint)}</Prop>}
        {typeof d?.peak_risk === "number" && <Prop k="Peak failure risk">{(d.peak_risk * 100).toFixed(0)}%</Prop>}
        {d?.model && <Prop k="Model"><span className="font-mono">{String(d.model)}{d.model_version ? ` @ ${String(d.model_version)}` : ""}</span></Prop>}
        <Prop k="Scenario id">{scenario ? <span className="font-mono">{scenario}</span> : <span className="text-slate-500">{hiddenForRole ? "hidden for your role" : "none (background event)"}</span>}</Prop>
      </dl>
      {d?.mitre && d.mitre.length > 0 && (
        <div>
          <div className="mb-1 text-xs font-medium text-slate-300">MITRE ATT&amp;CK mapping <span className="font-normal text-slate-500">(detector-assigned technique tags, not a finding)</span></div>
          <ul className="space-y-1">
            {d.mitre.map((m) => (
              <li key={m.id} className="rounded bg-ink-800 px-2 py-1 text-xs"><span className="font-mono text-violet-300">{m.id}</span> {m.name}{m.tactic && <span className="text-slate-500"> · {m.tactic}</span>}{m.matrix && <span className="text-slate-500"> · {m.matrix}</span>}</li>
            ))}
          </ul>
        </div>
      )}
      {feats.length > 0 && (
        <div>
          <div className="mb-1 text-xs font-medium text-slate-300">Most deviating features (anomaly model)</div>
          <table className="w-full text-xs">
            <thead><tr className="text-left text-[11px] text-slate-500"><th className="py-0.5 font-medium">feature</th><th className="py-0.5 font-medium">direction</th><th className="py-0.5 text-right font-medium">robust z</th><th className="py-0.5 text-right font-medium">share</th></tr></thead>
            <tbody>
              {feats.slice(0, 5).map((f) => (
                <tr key={f.feature} className="border-t border-ink-700/40"><td className="py-0.5 font-mono text-slate-200">{f.feature}</td><td className="py-0.5">{f.direction}</td><td className="py-0.5 text-right font-mono tabular-nums">{f.robust_z.toFixed(1)}</td><td className="py-0.5 text-right font-mono tabular-nums">{(f.share * 100).toFixed(0)}%</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {hiddenForRole && <p className="rounded bg-ink-800 px-2 py-1.5 text-[11px] text-slate-400">Raw security-event attributes (MITRE tags, scenario id, detector) are hidden for your role (they need the <code>read:security</code> permission).</p>}
      {d && !hiddenForRole && (
        <details className="text-xs">
          <summary className="cursor-pointer text-slate-400 hover:text-slate-200">Raw evidence details (JSON)</summary>
          <pre className="mt-1 max-h-56 overflow-auto rounded bg-ink-900 p-2 text-[11px] leading-snug text-slate-300">{JSON.stringify(d, null, 2)}</pre>
        </details>
      )}
    </div>
  );
}
