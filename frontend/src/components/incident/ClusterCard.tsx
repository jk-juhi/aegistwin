"use client";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge, Card, SeverityBadge } from "@/components/ui";
import { AssetLink } from "@/components/asset";
import { EvidenceTimeline } from "./EvidenceTimeline";
import { ScoreMeters, StatusBadge, VerdictBadge } from "./parts";
import { InconclusiveSeverityNote, STRENGTH_NOTE } from "./Verdict";
import type { LiveCluster } from "./types";
import { RULE_READING, ruleCode, ruleText } from "./util";

/** One live correlation cluster (from /api/intelligence/live). `incident`: undefined = still matching, null = none exists. */
export function ClusterCard({ cluster: c, incident }: { cluster: LiveCluster; incident?: { id: string; status: string } | null }) {
  const code = ruleCode(c.verdict_rule);
  const nOps = c.graph.nodes.filter((n) => n.domain === "operational").length;
  const nSec = c.graph.nodes.length - nOps;
  return (
    <Card
      title={<span className="flex flex-wrap items-center gap-2"><VerdictBadge verdict={c.verdict} />{code && <Badge tone="brand" className="font-mono">Rule {code}</Badge>}<SeverityBadge severity={c.severity} /></span>}
      actions={incident ? (
        <Link href={`/app/incidents/${incident.id}`} className="inline-flex items-center gap-1.5 rounded-lg border border-ink-600 bg-ink-800 px-2.5 py-1 text-xs font-medium text-slate-100 hover:bg-ink-700">
          {incident.id} <StatusBadge status={incident.status} /> <ArrowRight size={12} aria-hidden />
        </Link>
      ) : <span className="text-[11px] text-slate-500">{incident === undefined ? "matching incident…" : "no incident yet"}</span>}
    >
      <div className="grid gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">{c.title}</h3>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
              <span>Primary asset <AssetLink id={c.primary_asset} /></span>
              <span><b className="font-mono text-slate-200">{c.graph.nodes.length}</b> evidence items ({nOps} operational, {nSec} security)</span>
              <span>combined risk <b className="font-mono text-slate-100">{c.risk_score.toFixed(0)}/100</b></span>
            </div>
          </div>
          <InconclusiveSeverityNote verdict={c.verdict} severity={c.severity} rule={c.verdict_rule} />
          <ScoreMeters operational={c.scores.operational} security={c.scores.security} link={c.scores.link_strength} compact />
          <div className="rounded-lg bg-ink-900/60 p-2.5 text-xs">
            <div className="text-slate-300"><span className="font-mono text-sky-300">{code ?? "Rule"}</span>: {ruleText(c.verdict_rule)}</div>
            {code && RULE_READING[code] && <p className="mt-1 text-slate-400">{RULE_READING[code]}</p>}
            <p className="mt-1 text-[11px] text-slate-500">Verdict strength <b className="font-mono text-slate-300">{c.verdict_strength.toFixed(2)}</b> – {STRENGTH_NOTE}.</p>
          </div>
        </div>
        <div className="min-w-0">
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Evidence timeline (operational vs security)</div>
          <EvidenceTimeline nodes={c.graph.nodes} edges={c.graph.edges} compact />
        </div>
      </div>
    </Card>
  );
}
