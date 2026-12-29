"use client";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AssetLink } from "@/components/asset";
import { CategoryChip, StatusBadge, VerdictBadge, fmtDur, verdictText } from "@/components/lab/badges";
import { RunTimeline } from "@/components/lab/RunTimeline";
import { SafetyBanner } from "@/components/lab/SafetyBanner";
import type { Run } from "@/components/lab/types";
import { useNow } from "@/components/lab/useNow";
import { compareVerdict, overlappingRuns } from "@/components/lab/verdict";
import { Denied, isForbidden } from "@/components/security/shared";
import { Card, Empty, ErrorBox, PageHeader, SeverityBadge, SimBadge, Spinner } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtNum, fmtTime } from "@/lib/format";
import { useFetch } from "@/lib/hooks";

export default function RunDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { can, loading: authLoading } = useAuth();
  const nowS = useNow(1000);
  const all = useFetch<{ runs: Run[] }>(!authLoading && can("read:ops") ? "/simulation/runs" : null, { limit: 50 }, { intervalMs: 10000 });
  const run = useFetch<Run>(!authLoading && id ? `/simulation/runs/${encodeURIComponent(id)}` : null, undefined, { intervalMs: 3000 });

  const back = (
    <Link href="/app/simulation-lab" className="mb-3 inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white">
      <ArrowLeft size={13} aria-hidden="true" /> Simulation Lab
    </Link>
  );

  if (authLoading || (run.loading && !run.data)) return <div>{back}<Spinner label="Loading run…" /></div>;
  if (run.error && !run.data) {
    if (isForbidden(run.error)) return <Denied title="Simulation run" needs="read:ops" />;
    if (run.error instanceof ApiError && run.error.status === 404) {
      return (
        <div>
          {back}
          <Empty>No run with id <span className="font-mono">{id}</span> exists in this environment.</Empty>
        </div>
      );
    }
    return <div>{back}<ErrorBox error={run.error} retry={run.reload} /></div>;
  }
  const r = run.data;
  if (!r) return <div>{back}<Empty>Run not found.</Empty></div>;

  const v = compareVerdict(r, nowS);
  const overlap = overlappingRuns(r, all.data?.runs ?? [], nowS);
  const elapsed = r.status === "running" ? r.elapsed_s : r.ended_at ? r.ended_at - r.started_at : null;
  const pct = r.status === "running" && r.duration_s && r.elapsed_s !== null ? Math.min(100, (r.elapsed_s / r.duration_s) * 100) : null;

  return (
    <div>
      {back}
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {r.name} <StatusBadge status={r.status} />
          </span>
        }
        subtitle={<span className="font-mono">{r.id}</span>}
        actions={<SimBadge />}
      />
      <SafetyBanner />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Run summary" className="lg:col-span-1">
          <dl className="grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-2 text-sm">
            <dt className="text-slate-400">Scenario</dt>
            <dd className="font-mono text-xs text-slate-200">{r.scenario}</dd>
            <dt className="text-slate-400">Category</dt>
            <dd><CategoryChip category={r.category} /></dd>
            <dt className="text-slate-400">Target</dt>
            <dd className="text-slate-200">{r.asset_id ? <AssetLink id={r.asset_id} /> : <span className="text-slate-500">none (not machine-specific)</span>}</dd>
            <dt className="text-slate-400">Started</dt>
            <dd className="text-slate-200">{fmtTime(r.started_at, true)}</dd>
            <dt className="text-slate-400">Ended</dt>
            <dd className="text-slate-200">{r.ended_at ? fmtTime(r.ended_at, true) : r.status === "running" ? "still running" : "–"}</dd>
            <dt className="text-slate-400">Duration</dt>
            <dd className="tabular-nums text-slate-200">
              {fmtDur(elapsed)} <span className="text-slate-500">of {fmtDur(r.duration_s)} planned</span>
            </dd>
          </dl>
          {pct !== null && (
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-ink-700" role="progressbar" aria-label="Run progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
              <div className="h-full rounded-full bg-brand-400 transition-[width] duration-700 ease-linear motion-reduce:transition-none" style={{ width: `${pct}%` }} />
            </div>
          )}
        </Card>

        <Card title="Observed vs expected verdict" className="lg:col-span-2" actions={<VerdictBadge state={v.state} />}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg bg-ink-900 p-3">
              <div className="text-[11px] uppercase tracking-wide text-slate-500">Expected (what a correct system should conclude)</div>
              <div className="mt-1 text-base font-semibold text-emerald-300">{verdictText(r.expected_verdict)}</div>
            </div>
            <div className="rounded-lg bg-ink-900 p-3">
              <div className="text-[11px] uppercase tracking-wide text-slate-500">Observed (highest-risk incident of this run)</div>
              <div className="mt-1 text-base font-semibold text-slate-100">{v.primary ? verdictText(v.primary) : r.status === "running" ? "Not yet" : "No incident"}</div>
              {v.observed.length > 1 && <div className="mt-0.5 text-xs text-slate-400">All verdicts: {v.observed.map(verdictText).join(", ")}</div>}
            </div>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-300">{v.note}</p>
          {overlap.length > 0 && (
            <p className="mt-2 rounded-lg border border-amber-400/30 bg-amber-400/10 p-2 text-xs leading-relaxed text-amber-100">
              {overlap.length} other scenario run{overlap.length === 1 ? "" : "s"} overlapped with this one ({overlap.slice(0, 4).map((o) => o.scenario).join(", ")}
              {overlap.length > 4 ? ", …" : ""}). The platform correlates all evidence together, so incidents may combine evidence from several runs and this comparison is less reliable. Run one scenario at a time for a clean check.
            </p>
          )}
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
            A match means the platform&apos;s conclusion for this simulated scenario agreed with the scenario&apos;s design. It is a single synthetic test, not a measure of detection accuracy on real plants.
          </p>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Incidents produced" subtitle="Incidents whose evidence is tagged with this run">
          {r.incidents.length === 0 ? (
            <Empty>{r.status === "running" ? "No incident yet. The platform opens one when evidence from several signals is consistent enough." : "This run produced no incident."}</Empty>
          ) : (
            <ul className="space-y-2">
              {r.incidents.map((i) => (
                <li key={i.id} className="rounded-lg border border-ink-700 bg-ink-900/60 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link href={`/app/incidents/${i.id}`} className="font-mono text-sm text-brand-300 underline">
                      {i.id}
                    </Link>
                    <span className="flex items-center gap-2">
                      <SeverityBadge severity={i.severity} />
                      <span className="text-xs tabular-nums text-slate-400">risk {fmtNum(i.risk_score, 0)}/100</span>
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-200">{i.title}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Verdict: <b className="text-slate-200">{verdictText(i.verdict)}</b>
                    {!can("read:incidents") && " · your role sees the summary only"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Timeline" subtitle="What happened during the run">
          <RunTimeline run={r} nowS={nowS} />
        </Card>
      </div>

      <div className="mt-4 flex flex-wrap gap-3 text-xs">
        <Link href="/app/dashboard" className="text-brand-300 underline">Dashboard</Link>
        <Link href="/app/digital-twin" className="text-brand-300 underline">Digital twin</Link>
        {can("read:security") && <Link href="/app/cybersecurity" className="text-brand-300 underline">Security events</Link>}
        <Link href="/app/ai-analyst" className="text-brand-300 underline">Ask the AI analyst</Link>
      </div>
    </div>
  );
}
