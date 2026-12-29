"use client";
import Link from "next/link";
import { ClipboardPlus } from "lucide-react";
import { AlarmDot, RiskBadge, StatusPill } from "@/components/asset";
import { Badge, Button, Card, Empty, Stat, Table, Td } from "@/components/ui";
import { cn, fmtNum, fmtPct } from "@/lib/format";
import type { FetchState } from "@/lib/hooks";
import { bandTone, FetchView, Note, ValueBar, featureLabel } from "./common";
import type { PdmOverview, PdmRow } from "./types";

const maintTone = (s: string | null): "ok" | "warn" | "bad" | "brand" | "slate" => (s === "ok" ? "ok" : s === "due" ? "warn" : s === "overdue" ? "bad" : s === "in_service" ? "brand" : "slate");

function Drivers({ row }: { row: PdmRow }) {
  if (!row.contributors.length) return <span className="text-xs text-slate-500" title="No input moves the predicted risk materially versus its training median">none above threshold</span>;
  return (
    <ul className="flex flex-wrap gap-1">
      {row.contributors.map((c) => (
        <li key={c.feature} title={`${featureLabel(c.feature)} = ${fmtNum(c.value, 1)}; ${c.direction} (effect ${c.effect >= 0 ? "+" : ""}${c.effect.toFixed(3)})`}>
          <Badge tone={Math.abs(c.effect) < 0.05 ? "slate" : c.effect > 0 ? "warn" : "ok"}>
            <span aria-hidden="true">{c.effect > 0 ? "▲" : "▼"}</span> {c.feature} <span className="font-normal opacity-80">{c.effect >= 0 ? "+" : ""}{c.effect.toFixed(Math.abs(c.effect) < 0.01 ? 4 : 2)}</span>
          </Badge>
        </li>
      ))}
    </ul>
  );
}

export function PdmFleet({ state, canWrite, onCreateOrder }: { state: FetchState<PdmOverview>; canWrite: boolean; onCreateOrder: (assetId: string) => void }) {
  return (
    <FetchView state={state} what="the predictive-maintenance ranking">
      {(d) => {
        const rows = d.assets;
        const count = (b: string) => rows.filter((r) => r.risk_band === b).length;
        const m = d.model;
        const top = rows[0];
        return (
          <>
            <Note tone="sim">{d.disclosure}</Note>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Stat label="Machines ranked" value={rows.length} />
              <Stat label="High risk band" value={count("high")} tone={count("high") ? "bad" : "default"} />
              <Stat label="Medium risk band" value={count("medium")} tone={count("medium") ? "warn" : "default"} />
              <Stat label="Maintenance due/overdue" value={rows.filter((r) => r.maintenance_status === "due" || r.maintenance_status === "overdue").length} hint="simulated wear thresholds" />
              <Stat label="Open work orders" value={rows.filter((r) => r.maintenance_open).length} />
            </div>

            <Card title="How the priority is computed" subtitle="Ranking is calculated by the API; shown here exactly as implemented.">
              <div className="rounded-lg border border-ink-600 bg-ink-900 px-3 py-2 font-mono text-[13px] text-slate-100">
                priority = (0.6 × failure_risk + 0.4 × anomaly_score) × (0.7 + 0.06 × criticality)
              </div>
              <ul className="mt-2 grid gap-1 text-xs text-slate-400 sm:grid-cols-3">
                <li><b className="text-slate-200">failure_risk</b> 0–1 from the <code className="font-mono">{m.name}</code> model ({m.family ?? "–"}, version <span className="font-mono">{m.version?.slice(-6) ?? "–"}</span>), trained on AI4I 2020.</li>
                <li><b className="text-slate-200">anomaly_score</b> 0–1 from the anomaly detector on the live simulated telemetry.</li>
                <li><b className="text-slate-200">criticality</b> 1–5 asset weight: multiplies the score by 0.76 (1) … 1.00 (5). Priority is therefore between 0 and 1.</li>
              </ul>
              {top && top.failure_risk !== null && top.anomaly_score !== null && (
                <p className="mt-2 text-xs text-slate-400">
                  Example (current top row, {top.asset_id}): ({fmtNum(top.failure_risk, 3)} × 0.6 + {fmtNum(top.anomaly_score, 3)} × 0.4) × (0.7 + 0.06 × {top.criticality}) = <b className="tabular-nums text-slate-100">{fmtNum((top.failure_risk * 0.6 + top.anomaly_score * 0.4) * (0.7 + 0.06 * top.criticality), 3)}</b> (API: {fmtNum(top.priority, 3)}; values are rounded to 3 decimals before the API combines them, and the live values keep moving).
                </p>
              )}
              <p className="mt-2 text-xs text-slate-500">
                Model headline on its held-out AI4I test split: {m.headline ? Object.entries(m.headline).map(([k, v]) => `${k.replace(/_/g, " ")} ${fmtNum(v, 3)}`).join(" · ") : "–"}
                {m.threshold !== null && <> · operating threshold {fmtNum(m.threshold, 3)}</>}. These numbers measure rule recovery on a synthetic dataset, not accuracy on these simulated machines.
              </p>
            </Card>

            <Card title="Fleet ranking" subtitle="Highest maintenance priority first. Refreshes every few seconds; a machine is not scored for ~20 s after start-up." pad={false}>
              {rows.length === 0 ? (
                <div className="p-4"><Empty>No machines returned by the API.</Empty></div>
              ) : (
                <Table head={["#", "Machine", "Crit.", "Failure risk", "Anomaly", "Priority", "Wear / service", "Model drivers (effect on risk)", canWrite ? "Work order" : "Open order"]}>
                  {rows.map((r, i) => {
                    const warm = r.failure_risk === null && r.anomaly_score === null; // the engine does not score a machine while it is warming up
                    return (
                      <tr key={r.asset_id} className="hover:bg-ink-800/50">
                        <Td className="tabular-nums text-slate-500">{i + 1}</Td>
                        <Td>
                          <Link href={`/app/machines/${r.asset_id}`} className="font-medium text-slate-100 hover:text-brand-300 hover:underline">{r.asset_id}</Link>
                          <div className="text-xs text-slate-400">{r.name} · {r.zone}</div>
                          {warm && <div className="mt-0.5"><StatusPill status={r.status ?? "running"} warmingUp /></div>}
                        </Td>
                        <Td className="tabular-nums" ><span title="Criticality 1 (low) … 5 (critical)">{r.criticality}/5</span></Td>
                        <Td className="min-w-36">
                          {r.failure_risk === null ? <span className="text-slate-500">–</span> : (
                            <div className="space-y-1">
                              <RiskBadge band={r.risk_band} value={r.failure_risk} />
                              <ValueBar value={r.failure_risk} tone={bandTone(r.risk_band)} label={`${r.asset_id} failure risk`} />
                            </div>
                          )}
                        </Td>
                        <Td className="min-w-28">
                          {r.anomaly_score === null ? <span className="text-slate-500">–</span> : (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 text-xs tabular-nums text-slate-200"><AlarmDot active={r.alarm} />{fmtPct(r.anomaly_score)}{r.alarm && <span className="text-rose-300">alarm</span>}</div>
                              <ValueBar value={r.anomaly_score} tone={r.anomaly_score >= 0.5 ? "bad" : "slate"} label={`${r.asset_id} anomaly score`} />
                            </div>
                          )}
                        </Td>
                        <Td className="min-w-28">
                          <div className="space-y-1">
                            <div className="text-sm font-semibold tabular-nums text-white">{fmtNum(r.priority, 3)}</div>
                            <ValueBar value={r.priority} tone="brand" label={`${r.asset_id} priority`} />
                          </div>
                        </Td>
                        <Td>
                          <div className="text-xs tabular-nums text-slate-300">{fmtNum(r.tool_wear_min, 0)} min</div>
                          <Badge tone={maintTone(r.maintenance_status)}>{(r.maintenance_status ?? "–").replace("_", " ")}</Badge>
                        </Td>
                        <Td className="max-w-72"><Drivers row={r} /></Td>
                        <Td>
                          {r.maintenance_open ? (
                            <Badge tone="brand">order open</Badge>
                          ) : canWrite ? (
                            <Button size="sm" variant="secondary" onClick={() => onCreateOrder(r.asset_id)} aria-label={`Create work order for ${r.asset_id}`}><ClipboardPlus size={13} /> Create</Button>
                          ) : (
                            <span className="text-xs text-slate-500">none</span>
                          )}
                        </Td>
                      </tr>
                    );
                  })}
                </Table>
              )}
            </Card>
            <p className={cn("text-xs text-slate-500")}>
              Model drivers: how much the predicted failure risk drops when that input is replaced by its training-set median (▲ raises risk, ▼ lowers it). The API returns no free-text recommended action; use the drivers, the wear/service state and your own procedures. Risk bands (low / medium / high) are assigned by the model service.
            </p>
          </>
        );
      }}
    </FetchView>
  );
}
