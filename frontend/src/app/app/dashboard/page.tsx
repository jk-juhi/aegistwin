"use client";
import Link from "next/link";
import { useMemo } from "react";
import { ActivityFeed } from "@/components/dashboard/ActivityFeed";
import { AssetRef, KindIcon, OfflineNotice, QueryError, SecurityLevel } from "@/components/dashboard/common";
import { FleetCard } from "@/components/dashboard/FleetCard";
import { buildScoreSeries, kindLabel, useFleet } from "@/components/dashboard/fleet";
import { Kpis, type IncidentSummary } from "@/components/dashboard/Kpis";
import { IncidentsSummaryCard, ReadingTip, ScenarioBanner, SecurityPostureCard } from "@/components/dashboard/SidePanels";
import { Card, Empty, PageHeader, Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { fmtTime } from "@/lib/format";
import { useFetch } from "@/lib/hooks";

interface Overview {
  engine: { leader: boolean; ticks: number; last_tick_ms: number; last_error: string | null; ws_clients: number; uptime_s: number };
  tick_ms_10min?: { p50?: number | null; p95?: number | null };
}

export default function DashboardPage() {
  const { can } = useAuth();
  const fleet = useFleet();
  const { machines, others, frame, history, online, status } = fleet;
  const incidentsQ = useFetch<{ incidents: IncidentSummary[]; detail_access: boolean }>("/incidents", { limit: 200 }, { intervalMs: 10000 });
  const overview = useFetch<Overview>("/analytics/overview", undefined, { intervalMs: 15000 });
  const series = useMemo(() => buildScoreSeries(history), [history]);
  const incidents = incidentsQ.data?.incidents ?? null;
  const basis = machines.find((m) => m.health)?.health?.basis;
  const sortedMachines = useMemo(() => [...machines].sort((a, b) => Number(b.alarm) - Number(a.alarm) || a.zone.localeCompare(b.zone) || a.id.localeCompare(b.id)), [machines]);
  const stamp = online && frame ? `live frame ${fmtTime(frame.ts)}` : fleet.polledAt ? `last poll ${fmtTime(fleet.polledAt)}` : null;

  return (
    <div>
      <PageHeader
        title="Operations dashboard"
        subtitle="Fleet status, anomaly alarms, failure risk and open incidents of the simulated factory – one view, updated every second."
        actions={stamp ? <span className="text-xs text-slate-400">{stamp}</span> : undefined}
      />
      <OfflineNotice online={online} status={status} pollError={!!fleet.error && machines.length > 0} />
      <ScenarioBanner scenarios={online && frame ? frame.scenarios : []} />
      <Kpis fleet={fleet} incidents={incidents} incidentsError={!!incidentsQ.error && !incidents} />
      {overview.data && (
        <p className="mt-2 text-[11px] text-slate-500">
          Engine ({overview.data.engine.leader ? "leader" : "follower"}): {overview.data.engine.ticks.toLocaleString("en-US")} ticks · last tick {Math.round(overview.data.engine.last_tick_ms)} ms · {overview.data.engine.ws_clients} live client{overview.data.engine.ws_clients === 1 ? "" : "s"}
          {overview.data.engine.last_error ? <span className="text-rose-300"> · last error: {overview.data.engine.last_error}</span> : null} · measured, not simulated
        </p>
      )}

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <section aria-label="Machines">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Machines ({machines.length})</h2>
              <Link href="/app/machines" className="text-xs text-brand-300 hover:underline">All assets &amp; table view</Link>
            </div>
            {fleet.loading ? (
              <Spinner label="Loading assets…" />
            ) : fleet.error && machines.length === 0 ? (
              <QueryError error={fleet.error} what="the asset fleet" retry={fleet.reload} />
            ) : machines.length === 0 ? (
              <Empty>No machines are registered.</Empty>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {sortedMachines.map((m) => (
                  <FleetCard key={m.id} a={m} series={series.get(m.id)} />
                ))}
              </div>
            )}
          </section>

          {others.length > 0 && (
            <Card
              title={`Network, IT / OT and cloud assets (${others.length})`}
              subtitle="No sensor telemetry – shown with their recent security activity level"
              actions={<Link href="/app/machines?group=network" className="text-xs text-brand-300 hover:underline">Open list</Link>}
            >
              <ul className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {others.map((o) => (
                  <li key={o.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="flex min-w-0 items-center gap-1.5 text-slate-200">
                      <KindIcon kind={o.kind} className="shrink-0 text-slate-500" />
                      <span className="truncate" title={`${o.name} – ${kindLabel(o.kind)}, ${o.zone}`}><AssetRef id={o.id} /></span>
                    </span>
                    <SecurityLevel level={o.security} />
                  </li>
                ))}
              </ul>
              {!can("read:security") && <p className="mt-2 text-[11px] text-slate-500">Security activity levels are shown as reported by the API; detailed security events need the analyst role.</p>}
            </Card>
          )}
        </div>

        <aside className="min-w-0 space-y-4" aria-label="Activity and incidents">
          <ActivityFeed incidents={incidents} />
          <IncidentsSummaryCard incidents={incidents} error={incidentsQ.error} loading={incidentsQ.loading} detailAccess={incidentsQ.data?.detail_access ?? false} />
          <SecurityPostureCard />
          <ReadingTip basis={basis} />
        </aside>
      </div>
    </div>
  );
}
