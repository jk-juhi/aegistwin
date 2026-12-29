"use client";
import { Stat } from "@/components/ui";
import { fmtNum, fmtPct } from "@/lib/format";
import type { Fleet } from "./fleet";

export interface IncidentSummary {
  id: string;
  title: string;
  status: string;
  severity: string;
  verdict: string;
  risk_score: number;
  primary_asset_id: string | null;
  summary: string;
  scenario_id: string | null;
  created_at: string;
  updated_at: string;
  simulated: boolean;
}
export const isOpenIncident = (i: IncidentSummary) => i.status === "open" || i.status === "investigating";

/** KPI row: monitored assets, machine states, alarms, incidents, fleet health, highest failure risk – derived from /api/assets + the live frame + /api/incidents. */
export function Kpis({ fleet, incidents, incidentsError }: { fleet: Fleet; incidents: IncidentSummary[] | null; incidentsError: boolean }) {
  const { assets, machines, others } = fleet;
  const have = assets.length > 0;
  const running = machines.filter((m) => m.status === "running").length;
  const idle = machines.filter((m) => m.status === "idle").length;
  const other = machines.length - running - idle;
  const warming = machines.filter((m) => m.warmingUp).length;
  const alarms = machines.filter((m) => m.alarm);
  const withHealth = machines.filter((m) => m.health);
  const avgHealth = withHealth.length ? withHealth.reduce((s, m) => s + (m.health?.score ?? 0), 0) / withHealth.length : null;
  const worst = withHealth.length ? withHealth.reduce((w, m) => ((m.health?.score ?? 100) < (w.health?.score ?? 100) ? m : w)) : null;
  const risky = machines.filter((m) => m.risk !== null && !m.warmingUp);
  const top = risky.length ? risky.reduce((w, m) => ((m.risk ?? 0) > (w.risk ?? 0) ? m : w)) : null;
  const openInc = incidents ? incidents.filter(isOpenIncident).length : null;
  const basis = withHealth[0]?.health?.basis;

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" data-tour="kpis">
      <Stat label="Monitored assets" value={have ? assets.length : "–"} hint={have ? `${machines.length} machines · ${others.length} network / IT / OT` : undefined} />
      <Stat
        label="Machines running"
        value={have ? `${running}/${machines.length}` : "–"}
        tone={have && running === machines.length ? "ok" : "default"}
        hint={have ? `${idle} idle${other ? ` · ${other} stopped/fault` : ""}${warming ? ` · ${warming} warming up` : ""}` : undefined}
      />
      <Stat label="Active alarms" value={have ? alarms.length : "–"} tone={alarms.length ? "bad" : "ok"} hint={alarms.length ? alarms.map((a) => a.id).join(", ") : have ? "no anomaly alarms" : undefined} />
      <Stat
        label="Open incidents"
        value={openInc ?? (incidentsError ? "n/a" : "–")}
        tone={openInc ? "warn" : "default"}
        hint={incidents ? `${incidents.length} recorded in total` : incidentsError ? "not available for your role" : undefined}
      />
      <div title={basis ? `Health index = ${basis}` : undefined}>
        <Stat
          label="Fleet avg. health"
          value={avgHealth === null ? "–" : fmtNum(avgHealth, 1)}
          tone={avgHealth === null ? "default" : avgHealth >= 80 ? "ok" : avgHealth >= 55 ? "warn" : "bad"}
          hint={worst?.health ? `lowest: ${worst.id} (${fmtNum(worst.health.score, 0)})` : "machines only"}
        />
      </div>
      <Stat
        label="Top failure risk"
        value={top ? fmtPct(top.risk, 0) : "–"}
        tone={!top ? "default" : top.band === "high" ? "bad" : top.band === "medium" ? "warn" : "ok"}
        hint={top ? `${top.id} · band ${top.band ?? "–"}` : undefined}
      />
    </div>
  );
}
