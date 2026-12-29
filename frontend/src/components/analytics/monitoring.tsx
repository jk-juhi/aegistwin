"use client";
import { Badge, Card, Empty, Stat, Table, Td } from "@/components/ui";
import { cn, fmtNum, fmtPct } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import { bandTone, FetchView, featureLabel, fmtMs, HBars, Note, statusBadge } from "./common";
import type { DriftReport, Monitoring } from "./types";

const PSI_CAP = 1;
const driftTone = (s: string): "ok" | "warn" | "bad" | "slate" => (s === "stable" ? "ok" : s === "moderate" ? "warn" : s === "significant" ? "bad" : "slate");
const barColor = { ok: "bg-emerald-400", warn: "bg-amber-400", bad: "bg-rose-400", slate: "bg-slate-500" };

/** PSI bar on a 0..1 axis with tick marks at the 0.1 and 0.25 thresholds. Bars above 1 are clipped (marked ▶) and the real value is printed. */
function PsiBar({ psi, status, label }: { psi: number; status: string; label: string }) {
  const tone = driftTone(status);
  return (
    <div className="relative h-3 w-full rounded-full bg-ink-700" role="meter" aria-label={`${label} PSI`} aria-valuenow={Number(psi.toFixed(3))} aria-valuemin={0} aria-valuemax={PSI_CAP} aria-valuetext={`PSI ${psi.toFixed(3)}, ${status}`}>
      <div className={cn("h-full rounded-full", barColor[tone])} style={{ width: `${Math.max(1.5, Math.min(100, (psi / PSI_CAP) * 100))}%` }} />
      <div className="absolute inset-y-[-2px] w-px bg-slate-300/60" style={{ left: "10%" }} aria-hidden="true" />
      <div className="absolute inset-y-[-2px] w-px bg-slate-300/60" style={{ left: "25%" }} aria-hidden="true" />
    </div>
  );
}

function DriftCard({ name, r, loadedVersion }: { name: string; r: DriftReport; loadedVersion?: string }) {
  const feats = Object.entries(r.features ?? {}).sort((a, b) => b[1].psi - a[1].psi);
  return (
    <Card
      title={<span className="font-mono">{name}</span>}
      subtitle={`Live inputs of the last 15 min vs. the training reference${loadedVersion ? ` · model version ${loadedVersion}` : ""}`}
      actions={<span className="flex items-center gap-2">{statusBadge(r.status)}</span>}
    >
      {r.status === "insufficient_data" ? (
        <Empty>Not enough recent running-machine rows to compute drift yet ({r.rows ?? 0} rows; at least 50 are needed).</Empty>
      ) : r.status === "no_reference" ? (
        <Empty>{r.note ?? "This model has no training reference for drift monitoring."}</Empty>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-slate-300">
            Worst feature PSI <b className="tabular-nums text-white">{fmtNum(r.max_psi, 3)}</b> over {fmtNum(r.rows, 0)} recent rows.
            {r.interpretation && <span className="text-slate-500"> {r.interpretation}.</span>}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-left text-sm">
              <thead>
                <tr className="border-b border-ink-700 text-xs uppercase tracking-wider text-slate-400">
                  <th className="px-2 py-2 font-medium">Feature</th>
                  <th className="w-1/3 px-2 py-2 font-medium">PSI (axis 0–{PSI_CAP}; ticks at 0.1 and 0.25)</th>
                  <th className="px-2 py-2 text-right font-medium">PSI</th>
                  <th className="px-2 py-2 font-medium">Status</th>
                  <th className="px-2 py-2 text-right font-medium">Live mean</th>
                  <th className="px-2 py-2 text-right font-medium">Training mean</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-700/60">
                {feats.map(([f, v]) => (
                  <tr key={f}>
                    <td className="px-2 py-1.5" title={f}>{featureLabel(f)}</td>
                    <td className="px-2 py-1.5"><PsiBar psi={v.psi} status={v.status} label={featureLabel(f)} /></td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-slate-100">{fmtNum(v.psi, 3)}{v.psi > PSI_CAP && <span aria-label="bar clipped at 1.0" title="bar clipped at 1.0"> ▶</span>}</td>
                    <td className="px-2 py-1.5"><Badge tone={driftTone(v.status)}>{v.status}</Badge></td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-slate-300">{fmtNum(v.live_mean, 2)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-slate-400">{fmtNum(v.ref_mean, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {name === "pdm_failure_risk" && r.status !== "stable" && (
            <Note tone="warn">Drift is expected for this model: it was trained on the synthetic AI4I 2020 dataset, while the live inputs come from AEGISTWIN&apos;s own simulator (a documented domain gap). It is a reason to treat its live scores as demonstration output, not evidence that something broke.</Note>
          )}
        </div>
      )}
    </Card>
  );
}

export function MonitoringTab() {
  const mon = useFetch<Monitoring>("/models/monitoring", undefined, { intervalMs: 20000 });
  return (
    <FetchView state={mon} what="model monitoring">
      {(d) => {
        const bands = ["low", "medium", "high"].map((b) => ({ label: b, value: d.failure_risk_band_counts_1h[b] ?? 0, tone: bandTone(b) }));
        const bandTotal = bands.reduce((s, b) => s + b.value, 0);
        const live = d.live_anomaly_performance;
        const latModels = Object.keys(d.inference_latency_inprocess);
        return (
          <>
            <details open className="rounded-xl border border-sky-500/25 bg-sky-500/5 p-3 text-sm text-slate-300">
              <summary className="cursor-pointer font-medium text-sky-100">What does “drift” mean here?</summary>
              <div className="mt-2 space-y-2 text-xs leading-relaxed">
                <p><b>Data drift</b> means the inputs a model sees now no longer look like the data it was trained on. We measure it with the <b>Population Stability Index (PSI)</b>: each input&apos;s distribution over the last 15 minutes is compared with the training reference stored with the model, using the same feature code as training.</p>
                <p>Reading PSI: <Badge tone="ok">&lt; 0.1 stable</Badge> <Badge tone="warn">0.1 – 0.25 moderate</Badge> <Badge tone="bad">&gt; 0.25 significant</Badge>. Significant drift is a prompt to review the model or retrain; it does not by itself prove the predictions are wrong. Drift is also not the same as accuracy: no labels are available live except from the simulator (see “live detection quality” below).</p>
              </div>
            </details>

            <div className="space-y-4">
              {Object.entries(d.drift).map(([n, r]) => <DriftCard key={n} name={n} r={r} loadedVersion={d.loaded[n]} />)}
              {Object.keys(d.drift).length === 0 && <Empty>No drift report available yet (no running-machine readings in the last 15 min).</Empty>}
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card title="Prediction distribution: failure-risk bands (last hour)" subtitle="Count of scored machine-ticks per band by the failure-risk model">
                {bandTotal === 0 ? <Empty>No failure-risk predictions in the last hour.</Empty> : (
                  <HBars items={bands} max={bandTotal} format={(v) => `${fmtNum(v, 0)} (${fmtPct(v / bandTotal, 1)})`} />
                )}
                <p className="mt-2 text-xs text-slate-500">Bands come from the model service; the distribution reflects the simulated fleet, where most machines run healthy.</p>
              </Card>

              <Card title="Live detection quality vs. simulator ground truth" subtitle={`Anomaly detector alarms, last ${live.window_min} min`}>
                {live.n === 0 ? <Empty>No anomaly predictions in the window yet.</Empty> : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <Stat label="Precision" value={live.precision === null ? "–" : fmtPct(live.precision, 1)} hint={`${live.tp} true / ${live.fp} false positives`} />
                      <Stat label="Recall" value={live.recall === null ? "–" : fmtPct(live.recall, 1)} hint={`${live.tp} caught / ${live.fn} missed`} />
                    </div>
                    <p className="text-xs text-slate-500">{live.n} scored ticks (TN {live.tn}). Basis: {live.basis}. This check exists only because the data is simulated; real plants have no such ground truth.</p>
                  </div>
                )}
              </Card>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card title="Inference latency (in-process)" subtitle="Rolling window since the server started" pad={false}>
                {latModels.length === 0 ? <div className="p-4"><Empty>No inference calls yet.</Empty></div> : (
                  <Table head={["Model", "Calls", "p50", "p95", "mean"]}>
                    {latModels.map((k) => {
                      const v = d.inference_latency_inprocess[k];
                      return (
                        <tr key={k}>
                          <Td className="font-mono text-xs">{k}</Td>
                          <Td className="tabular-nums text-slate-400">{fmtNum(v.n_calls, 0)}</Td>
                          <Td className="tabular-nums">{fmtMs(v.p50_ms)}</Td>
                          <Td className="tabular-nums">{fmtMs(v.p95_ms)}</Td>
                          <Td className="tabular-nums text-slate-400">{fmtMs(v.mean_ms)}</Td>
                        </tr>
                      );
                    })}
                  </Table>
                )}
              </Card>
              <Card title="Logged predictions (last hour)" subtitle="Stored per tick in the database, with the latency recorded at inference time" pad={false}>
                {Object.keys(d.per_model_db).length === 0 ? <div className="p-4"><Empty>No stored predictions in the last hour.</Empty></div> : (
                  <Table head={["Model", "Predictions", "Mean latency", "p95 latency"]}>
                    {Object.entries(d.per_model_db).map(([k, v]) => (
                      <tr key={k}>
                        <Td className="font-mono text-xs">{k}</Td>
                        <Td className="tabular-nums">{fmtNum(v.predictions_1h, 0)}</Td>
                        <Td className="tabular-nums">{fmtMs(v.mean_latency_ms)}</Td>
                        <Td className="tabular-nums">{fmtMs(v.p95_latency_ms)}</Td>
                      </tr>
                    ))}
                  </Table>
                )}
              </Card>
            </div>

            <Card title="Models loaded in the inference service">
              <ul className="flex flex-wrap gap-2">
                {Object.entries(d.loaded).map(([n, v]) => <li key={n}><Badge tone="slate"><span className="font-mono">{n}</span> <span className="font-mono text-slate-400">{v}</span></Badge></li>)}
              </ul>
            </Card>
          </>
        );
      }}
    </FetchView>
  );
}
