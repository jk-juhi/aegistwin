"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Bot, Download, Printer } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AssetLink } from "@/components/asset";
import {
  ActionsPanel, AssetPath, CaveatsList, EvidenceDetail, EvidenceGraph, EvidenceTimeline, FactsPanel, HypothesesPanel, IncidentWorkflow, ScoreBreakdown, StatusBadge, TelemetryTable, VerdictBadge, VerdictChangeNotice, VerdictExplanation, VerdictHistoryCard, useVerdictHistory,
} from "@/components/incident";
import type { IncidentDetail, IncidentSummary } from "@/components/incident";
import { Badge, Button, Card, Empty, ErrorBox, SeverityBadge, SimBadge, Spinner, btnClass } from "@/components/ui";
import { ApiError, getText } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtTime, timeAgo, verdictLabel } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import { useLive } from "@/lib/live";

const PRINT_CSS = `
@page { margin: 12mm; }
@media print {
  html, body { background: #fff !important; color: #111 !important; }
  aside, header.sticky, .no-print, [data-tour], nav, div.fixed { display: none !important; }
  main { padding: 0 !important; max-width: none !important; }
  .incident-print, .incident-print *:not([role="meter"] *):not([role="meter"]) { color: #111 !important; background-color: transparent !important; border-color: #b8bfcc !important; box-shadow: none !important; }
  .incident-print [role="meter"], .incident-print [role="meter"] * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .incident-print [role="meter"] { background-color: #e2e8f0 !important; }
  .incident-print svg text { fill: #111 !important; stroke: none !important; }
  .incident-print svg rect[fill-opacity], .incident-print svg circle[fill-opacity] { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .incident-print section, .incident-print .avoid-break { break-inside: avoid; }
  .incident-print a { text-decoration: none; }
}
`;

const ASK = (inc: IncidentDetail): { label: string; q: string }[] => [
  { label: "Explain this incident", q: `Explain incident ${inc.id}: why was it classified as "${verdictLabel[inc.verdict] ?? inc.verdict}" (${inc.report.verdict_rule.split(":")[0]}), and which alternative explanations should I rule out?` },
  { label: "What speaks against the main hypothesis?", q: `For incident ${inc.id}, what evidence argues against the leading hypothesis, and how likely is it that the signals are coincidental?` },
  { label: "Which safe checks first?", q: `For incident ${inc.id}, which read-only checks should I do first, and who must authorise any containment?` },
  { label: "Explain the link score", q: `For incident ${inc.id}, explain how the cross-domain link strength was computed from temporal, topology and type-prior factors.` },
];

function Section({ id, title, subtitle, actions, children, className }: { id: string; title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return <div id={id} className="scroll-mt-20"><Card title={title} subtitle={subtitle} actions={actions} className={className}>{children}</Card></div>;
}

export default function IncidentPage() {
  const { id } = useParams<{ id: string }>();
  const { can, user } = useAuth();
  const [halt, setHalt] = useState(false);
  const res = useFetch<IncidentDetail>(can("read:incidents") && !halt ? `/incidents/${encodeURIComponent(id)}` : null, undefined, { intervalMs: 10000 });
  const status = res.error instanceof ApiError ? res.error.status : null;
  useEffect(() => { if (status === 403 || status === 404) setHalt(true); }, [status]);
  const { subscribe } = useLive();
  const reloadRef = useRef(res.reload);
  reloadRef.current = res.reload;
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = subscribe((m) => {
      const inc = (m as { incident?: { id?: string } }).incident;
      if (m.type === "incident" && inc?.id === id) { if (t) clearTimeout(t); t = setTimeout(() => reloadRef.current(), 600); }
    });
    return () => { off(); if (t) clearTimeout(t); };
  }, [subscribe, id]);

  const vh = useVerdictHistory(id, can("read:incidents"));
  const [selected, setSelected] = useState<string | null>(null);
  const [dlErr, setDlErr] = useState<unknown>(null);
  const [dlBusy, setDlBusy] = useState(false);

  const d = res.data;
  const report = d?.report;
  const summaryFallback = useFetch<{ incidents: IncidentSummary[] }>(!can("read:incidents") || status === 403 ? "/incidents" : null, { q: id, limit: 20 });

  const evById = useMemo(() => new Map((report?.evidence ?? []).map((e) => [e.id, e])), [report]);
  const nodes = report?.graph.nodes;
  const selNode = nodes?.find((n) => n.id === selected) ?? null;
  const t0 = nodes?.length ? Math.min(...nodes.map((n) => n.ts)) : 0;

  const download = async () => {
    setDlBusy(true); setDlErr(null);
    try {
      const md = await getText(`/incidents/${encodeURIComponent(id)}/report.md`);
      const url = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url; a.download = `${id}.md`; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) { setDlErr(e); } finally { setDlBusy(false); }
  };

  const back = <Link href="/app/incidents" className="no-print inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"><ArrowLeft size={14} aria-hidden /> All incidents</Link>;

  if (!can("read:incidents") || status === 403) {
    const row = summaryFallback.data?.incidents.find((i) => i.id === id);
    return (
      <>
        {back}
        <h1 className="mt-3 text-xl font-semibold text-white">Incident {id}</h1>
        <div className="mt-4"><Empty>
          <p className="font-medium text-slate-200">Your role (<b>{user?.role}</b>) cannot view incident details.</p>
          <p className="mt-1">Evidence, score breakdown, hypotheses and the report need the <code>read:incidents</code> permission (engineer, analyst or admin). Incident summaries remain visible in the <Link className="underline" href="/app/incidents">incident list</Link>.</p>
        </Empty></div>
        {row && (
          <Card title="Summary (visible to your role)" className="mt-4">
            <div className="flex flex-wrap items-center gap-2"><SeverityBadge severity={row.severity} /><VerdictBadge verdict={row.verdict} /><StatusBadge status={row.status} /><span className="text-xs text-slate-400">risk {row.risk_score.toFixed(0)}/100 · {row.primary_asset_id}</span></div>
            <h2 className="mt-2 text-sm font-semibold text-slate-100">{row.title}</h2>
            <p className="mt-1 text-sm text-slate-300">{row.summary}</p>
          </Card>
        )}
      </>
    );
  }
  if (status === 404) return (<>{back}<div className="mt-4"><Empty><p className="font-medium text-slate-200">Incident {id} was not found.</p><p className="mt-1">It may not exist in this environment. <Link className="underline" href="/app/incidents">Back to the incident list</Link>.</p></Empty></div></>);
  if (res.error && !d) return (<>{back}<div className="mt-4"><ErrorBox error={res.error} retry={res.reload} /></div></>);
  if (!d || !report) return (<>{back}<Spinner label="Loading incident…" /></>);

  const canWrite = can("write:incidents");
  const sec = can("read:security");
  const qs = ASK(d);

  return (
    <div className="incident-print">
      <style>{PRINT_CSS}</style>
      {back}
      <header className="mb-5 mt-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm text-slate-400">{d.id}</span>
              <SeverityBadge severity={d.severity} /><StatusBadge status={d.status} /><VerdictBadge verdict={d.verdict} />
              <Badge className="font-mono" tone="slate">risk {d.risk_score.toFixed(0)}/100</Badge>
              <SimBadge />
            </div>
            <h1 className="mt-2 text-xl font-semibold text-white">{d.title}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
              <span>Primary asset <AssetLink id={d.primary_asset_id} /></span>
              <span>Created <time dateTime={d.created_at} title={timeAgo(d.created_at)}>{fmtTime(d.created_at, true)}</time></span>
              <span>Updated <time dateTime={d.updated_at}>{fmtTime(d.updated_at, true)}</time> ({timeAgo(d.updated_at)})</span>
              {d.scenario_id && <span>Scenario <span className="font-mono text-slate-300">{d.scenario_id}</span></span>}
            </div>
          </div>
          <div className="no-print flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={download} disabled={dlBusy}><Download size={14} aria-hidden /> {dlBusy ? "Preparing…" : "Download report (.md)"}</Button>
            <Button variant="secondary" size="sm" onClick={() => window.print()}><Printer size={14} aria-hidden /> Print</Button>
            <Link href={`/app/ai-analyst?incident=${encodeURIComponent(d.id)}&q=${encodeURIComponent(qs[0].q)}`} className={btnClass("primary", "sm")}><Bot size={14} aria-hidden /> Ask the AI analyst</Link>
          </div>
        </div>
        {dlErr ? <div className="mt-2"><ErrorBox error={dlErr} /></div> : null}
        <nav aria-label="On this page" className="no-print mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
          {[["verdict", "Verdict"], ["evidence", "Evidence graph & timeline"], ["narrative", "Facts vs hypotheses"], ["scores", "Score breakdown"], ["actions", "Safe actions"], ["telemetry", "Telemetry context"], ["workflow", "Workflow"]].map(([h, l]) => <a key={h} href={`#${h}`} className="hover:text-white hover:underline">{l}</a>)}
        </nav>
      </header>

      <div className="space-y-4">
        <VerdictChangeNotice rows={vh.rows} currentVerdict={report.verdict} latest={report.latest_assessment} />
        <div id="verdict" className="grid scroll-mt-20 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Card className="min-w-0" title="Verdict explanation" subtitle="Why the engine chose this verdict: a transparent rule over three scores.">
            <VerdictExplanation verdict={report.verdict} rule={report.verdict_rule} strength={report.verdict_strength} strengthNote={report.verdict_strength_note} scores={report.scores} risk={report.risk_score} severity={report.severity} />
            <div className="mt-5 border-t border-ink-700/60 pt-3">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Re-scoring history</div>
              <p className="mb-2 text-[11px] text-slate-500">The incident is re-scored on every correlation run while it is open; its verdict never downgrades on its own.</p>
              <VerdictHistoryCard state={vh} />
            </div>
          </Card>
          <Card className="min-w-0" title="Summary" subtitle="Generated from the scores; an association, not a finding of cause.">
            <p className="text-sm leading-relaxed text-slate-200">{report.summary}</p>
            {report.affected_assets && report.affected_assets.length > 0 && (
              <div className="mt-3"><div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Assets appearing in the evidence ({report.affected_assets.length})</div><div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">{report.affected_assets.map((a) => <AssetLink key={a} id={a} />)}</div></div>
            )}
            <p className="mt-3 text-[11px] text-slate-500">Environment: {report.environment ?? "simulated"}.</p>
          </Card>
        </div>

        <Section id="evidence" title="Evidence graph" subtitle="Each node is one detector output; each line is a weighted association between two of them. Click a node for its details.">
          <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="min-w-0">
              <EvidenceGraph nodes={report.graph.nodes} edges={report.graph.edges} selectedId={selected} onSelect={setSelected} />
              {report.score_breakdown.link.top_cross_domain_edges.length > 0 && (
                <div className="mt-3 avoid-break">
                  <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Asset paths of the strongest cross-domain links</div>
                  <ul className="space-y-1.5">
                    {report.score_breakdown.link.top_cross_domain_edges.slice(0, 3).map((e, i) => (
                      <li key={i} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-300"><span className="font-mono tabular-nums text-slate-100">w {e.weight.toFixed(2)}</span><AssetPath path={e.path} /><span className="text-slate-500">{e.dt_seconds >= 0 ? "+" : ""}{e.dt_seconds.toFixed(0)} s</span></li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <div className="min-w-0 rounded-lg border border-ink-700 bg-ink-900/50 p-3 xl:max-h-[620px] xl:overflow-auto">
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Selected evidence</div>
              {selNode ? <EvidenceDetail node={selNode} item={evById.get(selNode.id)} t0={t0} detailsHidden={!sec} />
                : <p className="text-sm text-slate-400">Click a node in the graph, or a row of the timeline below, to see its label, kind, severity, confidence, MITRE tags (security evidence) and scenario id.</p>}
            </div>
          </div>
        </Section>

        <Section id="timeline" title="Evidence timeline" subtitle="Operational and security evidence in two lanes on one time axis; lines show the same links as the graph.">
          <EvidenceTimeline nodes={report.graph.nodes} edges={report.graph.edges} selectedId={selected} onSelect={setSelected} list />
        </Section>

        <Section id="narrative" title="Narrative: facts versus hypotheses" subtitle="Facts are what was observed. Hypotheses are interpretations of those facts and must be checked by a person.">
          <div className="space-y-4">
            <FactsPanel nodes={report.graph.nodes} scores={report.scores} breakdown={report.score_breakdown} telemetry={report.telemetry_context} />
            <HypothesesPanel hypotheses={report.hypotheses} />
          </div>
        </Section>

        <Section id="scores" title="Score breakdown" subtitle="Every number behind the verdict and the risk score.">
          <ScoreBreakdown b={report.score_breakdown} risk={report.risk_score} rule={report.verdict_rule} />
        </Section>

        <div id="actions" className="grid scroll-mt-20 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Card className="min-w-0" title="Recommended safe actions" subtitle="Read-only investigation steps for a human. Not executed by the platform."><ActionsPanel actions={report.recommended_actions} /></Card>
          <Card className="min-w-0" title="Caveats"><CaveatsList caveats={report.caveats} /></Card>
        </div>

        <Section id="telemetry" title="Telemetry context" subtitle="Simulated sensor means before versus during the evidence window.">
          <TelemetryTable ctx={report.telemetry_context} />
        </Section>

        {d.events.length > 0 && (
          <Card title={`Linked security events (${d.events.length})`} subtitle="Raw events stored with this incident (needs read:security)." className="avoid-break">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead><tr className="border-b border-ink-700 text-[11px] uppercase tracking-wider text-slate-400"><th className="px-2 py-1.5 font-medium">Time</th><th className="px-2 py-1.5 font-medium">Asset</th><th className="px-2 py-1.5 font-medium">Severity</th><th className="px-2 py-1.5 font-medium">Event</th><th className="px-2 py-1.5 font-medium">Detector</th></tr></thead>
                <tbody className="divide-y divide-ink-700/50">
                  {d.events.map((e) => (<tr key={e.id}><td className="whitespace-nowrap px-2 py-1.5 font-mono">{fmtTime(e.ts)}</td><td className="px-2 py-1.5 font-mono">{e.asset_id}</td><td className="px-2 py-1.5"><SeverityBadge severity={e.severity} /></td><td className="px-2 py-1.5 text-slate-200">{e.title}</td><td className="px-2 py-1.5 font-mono text-slate-400">{e.detector}</td></tr>))}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        <Section id="workflow" title="Workflow" subtitle="Status, containment (simulated) and comments. Every change is attributed to you and written to the audit trail.">
          <IncidentWorkflow id={d.id} status={d.status} actions={d.actions} canWrite={canWrite} scenarioId={d.scenario_id} onChanged={res.reload} />
        </Section>

        <Card title="Ask the AI analyst" className="no-print">
          <p className="mb-2 text-xs text-slate-400">Opens the AI Analyst with this incident as context. Its answers cite the same stored evidence and are subject to the same limits.</p>
          <div className="flex flex-wrap gap-2">
            {qs.map((x) => <Link key={x.label} href={`/app/ai-analyst?incident=${encodeURIComponent(d.id)}&q=${encodeURIComponent(x.q)}`} className={btnClass("secondary", "sm")}><Bot size={13} aria-hidden /> {x.label}</Link>)}
          </div>
        </Card>
      </div>
    </div>
  );
}
