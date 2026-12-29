"use client";
import { FlaskConical, Info } from "lucide-react";
import Link from "next/link";
import { Badge, Card, Empty, SeverityBadge, Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { cn, SEVERITY_ORDER, timeAgo, verdictLabel } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import type { LiveScenario } from "@/lib/live";
import { AssetRef, QueryError } from "./common";
import { ENGINE_RULES } from "./fleet";
import { isOpenIncident, type IncidentSummary } from "./Kpis";

interface ScenarioInfo { key: string; name: string; category: string; summary: string; duration_s: number }

/** Banner for scenarios currently running in the sandbox engine (from `frame.scenarios`). */
export function ScenarioBanner({ scenarios }: { scenarios: LiveScenario[] }) {
  const { can } = useAuth();
  const { data } = useFetch<{ scenarios: ScenarioInfo[] }>(scenarios.length ? "/simulation/scenarios" : null);
  if (!scenarios.length) return null;
  const info = new Map((data?.scenarios ?? []).map((s) => [s.key, s]));
  const canLab = can("simulate:operational") || can("simulate:security");
  return (
    <div role="status" className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-amber-200">
          <FlaskConical size={16} aria-hidden="true" /> {scenarios.length === 1 ? "A simulation scenario is running" : `${scenarios.length} simulation scenarios are running`}
        </div>
        {canLab ? (
          <Link href="/app/simulation-lab" className="text-xs font-medium text-amber-200 underline hover:text-white">Open Simulation Lab</Link>
        ) : (
          <span className="text-xs text-amber-200/80">Started in the Simulation Lab</span>
        )}
      </div>
      <ul className="mt-2 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {scenarios.map((s) => {
          const i = info.get(s.key);
          const pct = s.duration_s > 0 ? Math.min(100, (s.elapsed_s / s.duration_s) * 100) : 0;
          return (
            <li key={s.id} className="rounded-lg bg-ink-900/60 p-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-slate-100">{i?.name ?? s.key.replace(/_/g, " ")}</span>
                {i && <Badge tone={i.category === "operational" ? "ops" : "sec"}>{i.category.replace("_", "-")}</Badge>}
              </div>
              <div className="mt-1 flex items-center justify-between text-slate-400">
                <span>{s.asset_id ? <>target <AssetRef id={s.asset_id} /></> : "fleet / network level"}</span>
                <span className="tabular-nums">{Math.round(s.elapsed_s)} s / {Math.round(s.duration_s)} s</span>
              </div>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-ink-700" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Scenario progress">
                <div className="h-full rounded-full bg-amber-400" style={{ width: `${pct}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[11px] text-amber-200/70">Injected simulated telemetry/events only – nothing outside AEGISTWIN is touched.</p>
    </div>
  );
}

const sevRank = (s: string) => SEVERITY_ORDER.indexOf(s);

export function IncidentsSummaryCard({ incidents, error, loading, detailAccess }: { incidents: IncidentSummary[] | null; error: Error | null; loading: boolean; detailAccess: boolean }) {
  const open = (incidents ?? []).filter(isOpenIncident).sort((a, b) => sevRank(b.severity) - sevRank(a.severity) || b.created_at.localeCompare(a.created_at));
  return (
    <Card title="Open incidents" subtitle="Cross-domain incidents from the correlation engine (simulated)" actions={<Link href="/app/incidents" className="text-xs text-brand-300 hover:underline">All incidents</Link>} pad={false}>
      <div className="p-3">
        {loading && !incidents ? (
          <Spinner />
        ) : error && !incidents ? (
          <QueryError error={error} what="incidents" />
        ) : open.length === 0 ? (
          <Empty>No open incidents{incidents && incidents.length ? ` (${incidents.length} resolved/closed in the history)` : ""}.</Empty>
        ) : (
          <ul className="space-y-2">
            {open.slice(0, 4).map((i) => (
              <li key={i.id} className="rounded-lg border border-ink-700/60 bg-ink-900/40 p-2.5 text-sm">
                <div className="flex items-start justify-between gap-2">
                  {detailAccess ? (
                    <Link href={`/app/incidents/${i.id}`} className="min-w-0 break-words font-medium text-slate-100 hover:underline">{i.title}</Link>
                  ) : (
                    <span className="min-w-0 break-words font-medium text-slate-100">{i.title}</span>
                  )}
                  <SeverityBadge severity={i.severity} />
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400">
                  <span className="font-mono">{i.id}</span>
                  <span>{verdictLabel[i.verdict] ?? i.verdict}</span>
                  <span>risk {Math.round(i.risk_score)}/100</span>
                  {i.primary_asset_id && <AssetRef id={i.primary_asset_id} />}
                  <span className="text-slate-500">{timeAgo(i.created_at)}</span>
                </div>
              </li>
            ))}
            {open.length > 4 && <li className="text-xs text-slate-400">+ {open.length - 4} more open</li>}
          </ul>
        )}
        {!detailAccess && incidents && <p className="mt-2 text-[11px] text-slate-500">Your role sees incident summaries only; evidence and actions need the engineer role or higher.</p>}
      </div>
    </Card>
  );
}

interface SecSummary {
  window_minutes: number;
  total: number;
  by_severity: Record<string, number>;
  asset_risk: { asset_id: string; level: number }[];
  top_techniques: { id: string; name: string; tactic: string; count: number }[];
  open_alerts: number;
}

/** Compact security posture – rendered only for roles with `read:security`. */
export function SecurityPostureCard() {
  const { can } = useAuth();
  const allowed = can("read:security");
  const { data, error, loading } = useFetch<SecSummary>(allowed ? "/security/summary" : null, { minutes: 60 }, { intervalMs: 15000 });
  if (!allowed) return null;
  const sevs = ["critical", "high", "medium", "low", "info"];
  return (
    <Card title="Security posture" subtitle={`Last ${data?.window_minutes ?? 60} min · simulated / replayed events`} actions={<Link href="/app/cybersecurity" className="text-xs text-brand-300 hover:underline">Cybersecurity</Link>}>
      {loading && !data ? (
        <Spinner />
      ) : error && !data ? (
        <QueryError error={error} what="security data" />
      ) : data ? (
        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-2xl font-semibold tabular-nums text-white">{data.total}</div>
              <div className="text-xs text-slate-400">security events</div>
            </div>
            <div>
              <div className={cn("text-2xl font-semibold tabular-nums", data.open_alerts ? "text-violet-300" : "text-slate-200")}>{data.open_alerts}</div>
              <div className="text-xs text-slate-400">high/critical alerts not yet acknowledged</div>
            </div>
          </div>
          <ul className="flex flex-wrap gap-1.5">
            {sevs.map((s) => (
              <li key={s} className="flex items-center gap-1 text-xs"><SeverityBadge severity={s} /><span className="tabular-nums text-slate-300">{data.by_severity[s] ?? 0}</span></li>
            ))}
          </ul>
          {data.asset_risk.length > 0 ? (
            <div>
              <div className="mb-1 text-[11px] uppercase tracking-wide text-slate-500">Assets with recent security activity (level 0–1, decays over ~3 min)</div>
              <ul className="space-y-1">
                {data.asset_risk.slice(0, 3).map((r) => (
                  <li key={r.asset_id} className="flex items-center gap-2 text-xs">
                    <span className="w-24 shrink-0"><AssetRef id={r.asset_id} /></span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-700"><div className="h-full rounded-full bg-violet-400" style={{ width: `${Math.round(r.level * 100)}%` }} /></div>
                    <span className="w-9 text-right tabular-nums text-slate-300">{r.level.toFixed(2)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-xs text-slate-400">No asset has recent security activity.</p>
          )}
          {data.top_techniques.length > 0 && (
            <p className="text-[11px] text-slate-400">
              Techniques observed (MITRE ATT&amp;CK labels attached by the detectors, not confirmed adversary behaviour): {data.top_techniques.slice(0, 3).map((t) => `${t.id} ${t.name} (${t.count})`).join("; ")}
            </p>
          )}
        </div>
      ) : (
        <Empty>No security data.</Empty>
      )}
    </Card>
  );
}

export function ReadingTip({ basis }: { basis?: string }) {
  return (
    <details className="group rounded-xl border border-ink-700/70 bg-ink-850/60 p-3 text-xs text-slate-400" open>
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-slate-200">
        <Info size={14} className="text-brand-300" aria-hidden="true" /> How to read this page
      </summary>
      <ul className="mt-2 list-disc space-y-1 pl-5 leading-relaxed">
        <li>Everything here is <b className="text-amber-300">simulated</b>: a fictional factory whose telemetry is generated, scored by models trained on public datasets.</li>
        <li><b className="text-slate-200">Health</b> = {basis ?? "a transparent index computed by the API from model outputs"}. It is a summary, not a measurement.</li>
        <li><b className="text-slate-200">Anomaly score</b> (0–1): {ENGINE_RULES.anomalyThreshold} is the detector&apos;s operating threshold. An <b className="text-slate-200">alarm</b> needs ≥ {ENGINE_RULES.alarmHits} of the last {ENGINE_RULES.alarmWindow} seconds at ≥ {ENGINE_RULES.alarmCut}.</li>
        <li><b className="text-slate-200">Failure risk</b>: bands low &lt; {Math.round(ENGINE_RULES.riskMedium * 100)} %, medium &lt; {Math.round(ENGINE_RULES.riskHigh * 100)} %, high above. The model was trained on the synthetic AI4I 2020 dataset – demonstration only.</li>
        <li><b className="text-slate-200">Warming up</b>: after a start the machine is deliberately not scored for ~{ENGINE_RULES.warmupSeconds} s.</li>
        <li>Sensor colours: amber/red = more than 25 % / 60 % away from the rated value (display aid). Sparkline: anomaly score, last 2 min.</li>
      </ul>
    </details>
  );
}
