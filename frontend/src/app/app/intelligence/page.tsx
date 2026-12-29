"use client";
import Link from "next/link";
import { Info, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AssetLink } from "@/components/asset";
import { ClusterCard, StatusBadge, VerdictBadge } from "@/components/incident";
import type { HistoryRow, IncidentDetail, IncidentSummary, LiveCluster, LiveResponse, Methodology } from "@/components/incident";
import { Button, Card, Empty, ErrorBox, LinkButton, PageHeader, SimBadge, Spinner, Table, Tabs, Td } from "@/components/ui";
import { ApiError, get, post } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtTime, timeAgo } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import { useLive } from "@/lib/live";

const WINDOWS = [
  { key: "5", label: "5 min", s: 300 },
  { key: "15", label: "15 min", s: 900 },
  { key: "30", label: "30 min", s: 1800 },
] as const;
type WKey = (typeof WINDOWS)[number]["key"];

const clusterKey = (c: LiveCluster) => c.graph.nodes.map((n) => n.id).sort().join(",");
type Match = { id: string; status: string } | null;

/** Matches live clusters to stored incidents by shared evidence node ids (exact), using the report of recent incidents. */
function useIncidentMatches(clusters: LiveCluster[], incidents: IncidentSummary[] | null) {
  const cache = useRef(new Map<string, string[]>());
  const [matches, setMatches] = useState<Record<string, Match> | null>(null);
  const sig = clusters.map(clusterKey).join("|") + "#" + (incidents ?? []).map((i) => `${i.id}:${i.updated_at}:${i.status}`).join("|");
  useEffect(() => {
    if (!incidents) return;
    let stop = false;
    (async () => {
      const recent = [...incidents].sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1)).slice(0, 10);
      await Promise.all(recent.map(async (i) => {
        const k = `${i.id}:${i.updated_at}`;
        if (cache.current.has(k)) return;
        try {
          const d = await get<IncidentDetail>(`/incidents/${i.id}`);
          cache.current.set(k, d.report?.node_ids ?? []);
        } catch { cache.current.set(k, []); }
      }));
      if (stop) return;
      const out: Record<string, Match> = {};
      for (const c of clusters) {
        const ids = new Set(c.graph.nodes.map((n) => n.id));
        let best: { i: IncidentSummary; n: number } | null = null;
        for (const i of recent) {
          const n = (cache.current.get(`${i.id}:${i.updated_at}`) ?? []).filter((x) => ids.has(x)).length;
          if (n > 0 && (!best || n > best.n)) best = { i, n };
        }
        out[clusterKey(c)] = best ? { id: best.i.id, status: best.i.status } : null;
      }
      setMatches(out);
    })();
    return () => { stop = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return matches;
}

export default function IntelligencePage() {
  const { can } = useAuth();
  const allowed = can("read:incidents");
  const [win, setWin] = useState<WKey>("5");
  const windowS = WINDOWS.find((w) => w.key === win)!.s;
  const live = useFetch<LiveResponse>(allowed ? "/intelligence/live" : null, { window_s: windowS }, { intervalMs: 10000 });
  const hist = useFetch<{ results: HistoryRow[] }>(allowed ? "/intelligence/history" : null, { limit: 30 }, { intervalMs: 20000 });
  const meth = useFetch<Methodology>(allowed ? "/intelligence/methodology" : null);
  const incs = useFetch<{ incidents: IncidentSummary[] }>(allowed ? "/incidents" : null, { limit: 40 }, { intervalMs: 15000 });
  const { subscribe } = useLive();
  const [running, setRunning] = useState(false);
  const [runMsg, setRunMsg] = useState<string | null>(null);
  const [runErr, setRunErr] = useState<unknown>(null);
  const [showAllHist, setShowAllHist] = useState(false);

  const reloadAll = useCallback(() => { live.reload(); hist.reload(); incs.reload(); }, [live, hist, incs]);
  const reloadRef = useRef(reloadAll);
  reloadRef.current = reloadAll;
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = subscribe((m) => { if (m.type === "incident") { if (t) clearTimeout(t); t = setTimeout(() => reloadRef.current(), 800); } });
    return () => { off(); if (t) clearTimeout(t); };
  }, [subscribe]);

  const clusters = useMemo(() => live.data?.clusters ?? [], [live.data]);
  const matches = useIncidentMatches(clusters, incs.data?.incidents ?? null);
  const incById = useMemo(() => new Map((incs.data?.incidents ?? []).map((i) => [i.id, i])), [incs.data]);

  const runNow = async () => {
    setRunning(true); setRunErr(null); setRunMsg(null);
    try { await post("/intelligence/run"); setRunMsg(`Correlation run finished at ${fmtTime(Date.now() / 1000)}.`); reloadAll(); } catch (e) { setRunErr(e); } finally { setRunning(false); }
  };

  if (!allowed) {
    return (
      <>
        <PageHeader title="Cross-domain Intelligence" />
        <Empty>Your role cannot view cross-domain correlation (it needs the <code>read:incidents</code> permission, i.e. engineer, analyst or admin). Viewers can see incident summaries on the <Link className="underline" href="/app/incidents">Incidents</Link> page.</Empty>
      </>
    );
  }
  const forbidden = live.error instanceof ApiError && live.error.status === 403;

  return (
    <>
      <PageHeader
        title="Cross-domain Intelligence"
        subtitle="Machine-health evidence and cyber evidence, correlated and explained. Every verdict shows the rule that produced it and the factors behind each link."
        actions={<><SimBadge /><Button size="sm" onClick={runNow} disabled={running}><RefreshCw size={14} className={running ? "animate-spin" : ""} aria-hidden /> {running ? "Running…" : "Run correlation now"}</Button></>}
      />

      <div role="note" className="mb-4 flex items-start gap-3 rounded-xl border border-sky-400/30 bg-sky-400/10 p-3.5 text-sm text-sky-100">
        <Info size={18} className="mt-0.5 shrink-0 text-sky-300" aria-hidden />
        <p><b>Correlation shows temporal, topological and statistical association between signals. It does not prove causation.</b> Scores are heuristic evidence strengths, not calibrated probabilities, and all data in this demo is simulated or replayed from public datasets.</p>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-slate-400" id="win-label">Correlation window</span>
          <div aria-labelledby="win-label"><Tabs tabs={WINDOWS.map((w) => ({ key: w.key, label: w.label }))} value={win} onChange={setWin} /></div>
        </div>
        <div className="text-xs text-slate-400" aria-live="polite">
          {live.data ? <>last {Math.round(live.data.window_s / 60)} min · <b className="font-mono text-slate-200">{live.data.evidence_nodes}</b> evidence item{live.data.evidence_nodes === 1 ? "" : "s"} loaded · <b className="font-mono text-slate-200">{clusters.length}</b> actionable cluster{clusters.length === 1 ? "" : "s"} · updated {timeAgo(live.data.ts)}</> : null}
        </div>
      </div>
      {runMsg && <div role="status" className="mb-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-sm text-emerald-200">{runMsg} Live view below is recomputed from the same evidence (not persisted); “Run correlation now” persists incidents and history.</div>}
      {runErr ? <div className="mb-3"><ErrorBox error={runErr} /></div> : null}

      <section aria-label="Live correlation clusters" className="space-y-4">
        {forbidden ? <Empty>Your role cannot view live correlation results.</Empty>
          : live.error && !live.data ? <ErrorBox error={live.error} retry={live.reload} />
          : live.loading && !live.data ? <Spinner label="Correlating live evidence…" />
          : clusters.length === 0 ? (
            <Empty>
              <div className="mx-auto max-w-2xl space-y-2">
                <p className="font-medium text-slate-200">No cross-domain evidence is currently active.</p>
                <p>In the last {Math.round(windowS / 60)} minutes {live.data && live.data.evidence_nodes > 0 ? <>the engine saw {live.data.evidence_nodes} isolated or weak signal{live.data.evidence_nodes === 1 ? "" : "s"}, none of which forms an actionable cluster (a sensor anomaly or a medium-or-higher security signal)</> : <>no anomaly alarms, failure-risk predictions or security events were recorded</>}. For a healthy simulated fleet this is the expected state.</p>
                <p>To see correlation at work, launch a scenario in the <Link className="underline" href="/app/simulation-lab">Simulation Lab</Link> (for example “Unauthorised PLC change + abnormal machine behaviour”). Evidence appears here within about half a minute. A longer window also shows evidence from earlier runs.</p>
                {(can("simulate:operational") || can("simulate:security")) && <div className="pt-1"><LinkButton href="/app/simulation-lab" size="sm">Open Simulation Lab</LinkButton></div>}
              </div>
            </Empty>
          ) : clusters.map((c) => <ClusterCard key={clusterKey(c)} cluster={c} incident={matches ? matches[clusterKey(c)] : undefined} />)}
        {live.error && live.data && <ErrorBox error={live.error} retry={live.reload} />}
      </section>

      <div className="mt-6 space-y-4">
        <Card title="Correlation history" subtitle="Results persisted by the periodic correlation runs (newest first). Several rows can refer to the same incident: an open incident is re-scored as new evidence arrives." pad={false}>
          {hist.error && !hist.data ? <div className="p-4"><ErrorBox error={hist.error} retry={hist.reload} /></div>
            : hist.loading && !hist.data ? <div className="px-4"><Spinner /></div>
            : !hist.data?.results.length ? <div className="p-4"><Empty>No correlation result has been stored yet. Results are written when evidence forms a cluster.</Empty></div>
            : (
              <>
                <Table head={["Time", "Primary asset", "Verdict", "Op.", "Sec.", "Risk", "Incident"]}>
                  {(showAllHist ? hist.data.results : hist.data.results.slice(0, 8)).map((r) => (
                    <tr key={r.id}>
                      <Td className="whitespace-nowrap text-xs text-slate-300" ><span title={fmtTime(r.created_at, true)}>{fmtTime(r.created_at)}</span></Td>
                      <Td><AssetLink id={r.primary_asset_id} /></Td>
                      <Td><VerdictBadge verdict={r.verdict} /></Td>
                      <Td className="font-mono text-xs tabular-nums">{r.operational_score.toFixed(2)}</Td>
                      <Td className="font-mono text-xs tabular-nums">{r.security_score.toFixed(2)}</Td>
                      <Td className="font-mono text-xs tabular-nums">{r.combined_risk.toFixed(0)}</Td>
                      <Td>{r.incident_id ? <Link href={`/app/incidents/${r.incident_id}`} className="inline-flex items-center gap-1.5 text-sky-300 hover:underline"><span className="font-mono text-xs">{r.incident_id}</span>{incById.get(r.incident_id) && <StatusBadge status={incById.get(r.incident_id)!.status} />}</Link> : <span className="text-slate-500">–</span>}</Td>
                    </tr>
                  ))}
                </Table>
                {hist.data.results.length > 8 && <div className="border-t border-ink-700/60 p-2 text-center"><Button variant="ghost" size="sm" onClick={() => setShowAllHist((v) => !v)}>{showAllHist ? "Show fewer" : `Show all ${hist.data.results.length}`}</Button></div>}
              </>
            )}
        </Card>

        <MethodologyPanel meth={meth} />
      </div>
    </>
  );
}

function MethodologyPanel({ meth }: { meth: ReturnType<typeof useFetch<Methodology>> }) {
  const m = meth.data;
  const priors = useMemo(() => Object.entries(m?.type_priors ?? {}).sort((a, b) => b[1] - a[1]), [m]);
  return (
    <Card title="Methodology" subtitle="Served by /api/intelligence/methodology – the same text the AI analyst cites.">
      {meth.error && !m ? <ErrorBox error={meth.error} retry={meth.reload} /> : !m ? <Spinner /> : (
        <div className="space-y-4 text-sm">
          <div className="rounded-lg border border-amber-400/30 bg-amber-400/10 p-2.5 text-xs text-amber-100"><b>Limits:</b> {m.limits}</div>
          <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-4">
          <Section title="Edge weight (link between two evidence items)"><code className="block break-words rounded bg-ink-900 p-2 font-mono text-xs leading-relaxed text-slate-200">{m.edge_weight}</code>
            <ul className="mt-1.5 space-y-0.5 text-xs text-slate-300">
              <li><b>temporal:</b> <code className="font-mono">{m.temporal}</code></li>
              <li><b>topology:</b> <code className="font-mono">{m.topology}</code></li>
              <li><b>edge threshold:</b> links with weight ≥ <code className="font-mono">{m.edge_threshold}</code> are kept; connected evidence forms a cluster.</li>
            </ul>
          </Section>
          <Section title="Scores"><ul className="space-y-1 text-xs text-slate-300"><li><b>Operational:</b> {m.operational_score}</li><li><b>Security:</b> {m.security_score}</li><li><b>Risk:</b> {m.risk}</li></ul></Section>
          </div>
          <div className="space-y-4">
          <Section title="Verdict rules (first match wins)">
            <ol className="space-y-1 text-xs">{m.verdict_rules.map((r) => <li key={r} className="rounded bg-ink-900 px-2 py-1 font-mono text-slate-200">{r}</li>)}</ol>
            <p className="mt-1 text-[11px] text-slate-500">op = operational score, sec = security score, link = cross-domain link strength (0..1).</p>
          </Section>
          <Section title="Type priors (expert-set, not learned)">
            <p className="mb-1 text-[11px] text-slate-500">How plausible a mechanism is between two kinds of evidence; multiplies into the edge weight.</p>
            <div className="grid gap-x-6 gap-y-1 2xl:grid-cols-2">
              {priors.map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-2 text-xs"><span className="min-w-0 break-words text-slate-300">{k}</span><span className="flex items-center gap-1.5"><span className="h-1.5 w-12 overflow-hidden rounded-full bg-ink-700"><span className="block h-full rounded-full bg-sky-400" style={{ width: `${v * 100}%` }} /></span><span className="w-8 text-right font-mono tabular-nums text-slate-200">{v.toFixed(2)}</span></span></div>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-slate-500">Pairs of evidence kinds that are not listed fall back to the engine's default prior.</p>
          </Section>
          </div>
          </div>
        </div>
      )}
    </Card>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <div><h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">{title}</h3>{children}</div>;
}

