"use client";
import { useCallback, useEffect, useMemo } from "react";
import { E2EGuide } from "@/components/lab/E2EGuide";
import { RunHistory } from "@/components/lab/RunHistory";
import { RunningPanel } from "@/components/lab/RunningPanel";
import { SafetyBanner } from "@/components/lab/SafetyBanner";
import { ScenarioCard } from "@/components/lab/ScenarioCard";
import type { Run, ScenariosResp } from "@/components/lab/types";
import { useLauncher } from "@/components/lab/useLauncher";
import { useNow } from "@/components/lab/useNow";
import { isForbidden } from "@/components/security/shared";
import { Card, ErrorBox, PageHeader, SimBadge, Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useFetch } from "@/lib/hooks";
import { useLive, type LiveScenario } from "@/lib/live";

export default function SimulationLabPage() {
  const { user, can, loading } = useAuth();
  const canOps = can("simulate:operational");
  const canSec = can("simulate:security");
  const canAny = canOps || canSec;
  const { frame, status, subscribe } = useLive();
  const nowS = useNow(1000);

  const scen = useFetch<ScenariosResp>(!loading ? "/simulation/scenarios" : null);
  const runsQ = useFetch<{ runs: Run[] }>(!loading && can("read:ops") ? "/simulation/runs" : null, { limit: 30 }, { intervalMs: 5000 });
  const runs = useMemo(() => runsQ.data?.runs ?? null, [runsQ.data]);
  const reloadRuns = runsQ.reload;
  const launcher = useLauncher(reloadRuns);

  // refresh the history right away when the engine reports a scenario ending or an incident opening
  useEffect(
    () =>
      subscribe((m) => {
        if (m.type === "scenario" || m.type === "incident") reloadRuns();
      }),
    [subscribe, reloadRuns],
  );

  const liveOpen = status === "open" && !!frame;
  const running: LiveScenario[] = useMemo(() => {
    if (liveOpen && frame) return frame.scenarios;
    return (runs ?? []).filter((r) => r.status === "running").map((r) => ({ id: r.id, key: r.scenario, asset_id: r.asset_id, elapsed_s: r.elapsed_s ?? 0, duration_s: r.duration_s ?? 0 }));
  }, [liveOpen, frame, runs]);

  const onStopped = useCallback(() => reloadRuns(), [reloadRuns]);

  if (loading) return <Spinner />;
  const role = user?.role ?? "–";

  return (
    <div>
      <PageHeader
        title="Simulation Lab"
        subtitle="Launch predefined, safe scenarios and check whether the platform reaches the conclusion a correct system should. Every scenario is simulated."
        actions={<SimBadge />}
      />
      <SafetyBanner />

      {!canAny && (
        <div role="status" className="mb-5 rounded-xl border border-violet-400/30 bg-violet-500/10 p-4 text-sm text-slate-200">
          <p className="font-medium text-white">Your role ({role}) cannot launch scenarios.</p>
          <p className="mt-1 text-slate-300">
            Operational scenarios need <code className="rounded bg-ink-800 px-1 text-xs">simulate:operational</code> (engineer, analyst, admin). Security, cross-domain and inconclusive-control scenarios need <code className="rounded bg-ink-800 px-1 text-xs">simulate:security</code> (analyst, admin). You can still read the catalogue and the run history below.
          </p>
        </div>
      )}
      {canAny && (
        <p className="mb-5 text-xs text-slate-400">
          Your role ({role}) can launch {canOps && canSec ? "operational and security scenarios" : canOps ? "operational scenarios only" : "security scenarios only"}.
        </p>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <RunningPanel running={running} scenarios={scen.data?.scenarios ?? []} live={liveOpen} onStopped={onStopped} canStop={canAny} />
        {canAny ? (
          <E2EGuide runs={runs ?? []} launcher={launcher} running={running.length} canLaunch={canSec} machineOk={!!scen.data?.machines.some((m) => m.id === "CNC-01")} canIncidents={can("read:incidents")} />
        ) : (
          <Card title="Guided end-to-end demo" subtitle="Available to roles that can launch cross-domain scenarios">
            <p className="text-sm text-slate-300">The guided demo walks through launching the cross-domain scenario, watching the dashboard and twin, opening the resulting incident and asking the AI analyst. It needs the analyst or admin role.</p>
          </Card>
        )}
      </div>

      <h2 className="mb-3 mt-6 text-sm font-semibold tracking-wide text-slate-100">Scenarios</h2>
      {scen.error && !scen.data ? (
        <ErrorBox error={isForbidden(scen.error) ? new Error("Your role cannot view the scenario catalogue.") : scen.error} retry={scen.reload} />
      ) : !scen.data ? (
        <Spinner label="Loading scenarios…" />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {scen.data.scenarios.map((s) => (
            <ScenarioCard key={s.key} s={s} machines={scen.data!.machines} running={running.length} launcher={launcher} role={role} />
          ))}
        </ul>
      )}

      <div className="mt-6">
        {runsQ.error && isForbidden(runsQ.error) ? (
          <Card title="Run history">
            <p className="text-sm text-slate-400">Your role cannot view run history.</p>
          </Card>
        ) : (
          <RunHistory runs={runs} error={runsQ.error} loading={runsQ.loading} retry={runsQ.reload} nowS={nowS} />
        )}
      </div>
    </div>
  );
}
