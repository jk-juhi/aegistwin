"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Card, Empty, ErrorBox, Spinner, Stat } from "@/components/ui";
import { fmtNum, fmtPct } from "@/lib/format";
import { useFetch, type FetchState } from "@/lib/hooks";
import { RulChart } from "./charts";
import { FetchView, Forbidden, isForbidden, KV, Note } from "./common";
import type { ModelEvaluation, RulEngine, RulResult, Transparency } from "./types";

function useDebounced<T>(v: T, ms: number): T {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}

export function PdmRul() {
  const engines = useFetch<{ engines: RulEngine[]; disclosure: string }>("/rul/engines");
  return (
    <FetchView state={engines} what="the remaining-useful-life explorer">
      {(d) => <Explorer engines={[...d.engines].sort((a, b) => a.unit - b.unit)} disclosure={d.disclosure} />}
    </FetchView>
  );
}

function Explorer({ engines, disclosure }: { engines: RulEngine[]; disclosure: string }) {
  const [unit, setUnit] = useState<number>(() => engines.find((e) => e.true_rul_at_last_cycle <= 20 && e.observed_cycles > 100)?.unit ?? engines[0]?.unit ?? 1);
  const eng = engines.find((e) => e.unit === unit) ?? engines[0];
  const pick = useMemo(() => ({
    lowest: [...engines].sort((a, b) => a.true_rul_at_last_cycle - b.true_rul_at_last_cycle)[0]?.unit,
    longest: [...engines].sort((a, b) => b.observed_cycles - a.observed_cycles)[0]?.unit,
    shortest: [...engines].sort((a, b) => a.observed_cycles - b.observed_cycles)[0]?.unit,
  }), [engines]);
  const choose = (u: number | undefined) => { if (u !== undefined) setUnit(u); };
  const ev = useFetch<ModelEvaluation>("/models/rul_estimator/evaluation"); // needs read:models; optional extra detail

  return (
    <div className="space-y-4">
      <Note tone="sim">
        <b>Public benchmark data, not the plant machines.</b> {disclosure} The explorer replays {engines.length} engines with one operating condition and one fault mode. The AEGISTWIN factory machines are not scored by this model.
      </Note>
      <Card title="Engine" subtitle="Pick a benchmark test engine.">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,18rem)_1fr] md:items-end">
          <div>
            <label className="mb-1 block text-sm text-slate-300" htmlFor="rul-engine">Engine</label>
            <select id="rul-engine" value={unit} onChange={(e) => choose(Number(e.target.value))} className="w-full rounded-lg border border-ink-600 bg-ink-900 px-3 py-2 text-sm text-slate-100 focus:border-brand-400 focus:outline-none">
              {engines.map((e) => <option key={e.unit} value={e.unit}>Engine {e.unit} · {e.observed_cycles} cycles observed</option>)}
            </select>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick picks">
            <Button size="sm" variant="secondary" onClick={() => choose(pick.lowest)}>Closest to failure</Button>
            <Button size="sm" variant="secondary" onClick={() => choose(pick.longest)}>Longest history</Button>
            <Button size="sm" variant="secondary" onClick={() => choose(pick.shortest)}>Shortest history</Button>
          </div>
        </div>
      </Card>
      {eng && <EngineView key={eng.unit} eng={eng} clip={(ev.data?.metrics.rul_clip as number | undefined) ?? null} />}
      <ModelQuality ev={ev} />
    </div>
  );
}

function EngineView({ eng, clip }: { eng: RulEngine; clip: number | null }) {
  const last = eng.observed_cycles;
  const minCycle = Math.min(30, last);
  const [cycle, setCycle] = useState(last);
  const dCycle = useDebounced(cycle, 250);
  const rul = useFetch<RulResult>(`/rul/${eng.unit}`, { cycle: dCycle });
  const r = rul.data;
  const inside = r ? r.rul_true_clipped >= r.rul_low && r.rul_true_clipped <= r.rul_high : null;

  return (
    <>
      <Card title="Cycle" subtitle="Move the slider to see what the model would have predicted using only the data up to that cycle.">
        <div className="mb-1 flex items-baseline justify-between text-sm">
          <label htmlFor="rul-cycle" className="text-slate-300">Cycle</label>
          <span className="tabular-nums text-slate-100">{cycle} <span className="text-slate-500">of {last} observed</span></span>
        </div>
        <input id="rul-cycle" type="range" min={minCycle} max={last} step={1} value={cycle} disabled={last <= minCycle} onChange={(e) => setCycle(Number(e.target.value))} className="w-full accent-sky-400" />
        <div className="flex justify-between text-[10px] text-slate-500"><span>{minCycle} (the model uses a rolling 30-cycle window)</span><span>{last}</span></div>
        <p className="mt-2 text-xs text-slate-400">Ground truth for this test engine: it ran {eng.true_rul_at_last_cycle} more cycles after its last observed cycle {last} (unclipped; visible only because this is a benchmark replay).</p>
      </Card>

      {rul.error && !r ? (
        isForbidden(rul.error) ? <Forbidden what="the RUL model" error={rul.error} /> : <ErrorBox error={rul.error} retry={rul.reload} />
      ) : !r ? (
        <Spinner label="Running the RUL model…" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Predicted RUL" value={<>{fmtNum(r.rul_pred, 1)} <span className="text-sm font-normal text-slate-400">cycles</span></>} hint={`${fmtPct(r.interval_coverage_nominal)} interval ${fmtNum(r.rul_low, 1)} – ${fmtNum(r.rul_high, 1)}`} />
            <Stat label="True RUL at this cycle" value={<>{fmtNum(r.rul_true_clipped, 0)} <span className="text-sm font-normal text-slate-400">cycles</span></>} hint="from the benchmark labels, capped as in training" />
            <Stat label="Absolute error" value={fmtNum(Math.abs(r.rul_pred - r.rul_true_clipped), 1)} hint="|predicted − true|, this single cycle" />
            <Stat label="Truth inside interval?" value={inside === null ? "–" : inside ? "Yes" : "No"} tone={inside === null ? "default" : inside ? "ok" : "warn"} hint="a conformal interval misses about 1 in 5 by design" />
          </div>
          <Card title={`Engine ${r.unit}: predicted vs. true RUL`} subtitle={`Model re-run on the history up to cycle ${r.cycle}, at cut-points every 10 cycles over the previous ≤120 cycles. RUL values are capped (the label is piece-wise linear).`} actions={rul.loading ? <span className="text-xs text-slate-500" role="status">updating…</span> : null}>
            {r.trajectory.length === 0 ? <Empty>The API returned no trajectory.</Empty> : <RulChart points={r.trajectory} clip={clip} />}
            <p className="mt-2 text-xs text-slate-500">Model version <span className="font-mono">{r.version}</span> · server latency {fmtNum(r.latency_ms, 0)} ms</p>
          </Card>
        </>
      )}
    </>
  );
}

function ModelQuality({ ev }: { ev: FetchState<ModelEvaluation> }) {
  const tr = useFetch<Transparency>("/public/transparency");
  const model = tr.data?.models.find((m) => m.name === "rul_estimator");
  const unc = (ev.data?.metrics.uncertainty ?? null) as { test_empirical_coverage?: number; test_mean_interval_width?: number; nominal_coverage?: number; calibration_engines?: number } | null;
  const sel = (ev.data?.metrics.selected_test ?? null) as { r2?: number } | null;
  const h = model?.headline ?? null;
  return (
    <Card title="How good is this model? (figures reported by the API)" subtitle="Official FD001 test set: 100 engines, evaluated once at each engine's last observed cycle.">
      {tr.error && !tr.data ? (
        <ErrorBox error={tr.error} retry={tr.reload} />
      ) : !model ? (
        <Spinner />
      ) : (
        <div className="space-y-3">
          <KV cols={4} items={[
            { k: "RMSE", v: h?.rmse !== undefined ? `${fmtNum(h.rmse, 1)} cycles` : "–" },
            { k: "MAE", v: h?.mae !== undefined ? `${fmtNum(h.mae, 1)} cycles` : "–" },
            { k: "NASA score (lower = better)", v: fmtNum(h?.nasa_score, 0) },
            { k: "Interval coverage (test)", v: h?.interval_coverage !== undefined ? `${fmtPct(h.interval_coverage)}${unc?.nominal_coverage ? ` vs ${fmtPct(unc.nominal_coverage)} nominal` : ""}` : "–" },
            ...(sel?.r2 !== undefined ? [{ k: "R²", v: fmtNum(sel.r2, 3) }] : []),
            ...(unc?.test_mean_interval_width !== undefined ? [{ k: "Mean interval width", v: `${fmtNum(unc.test_mean_interval_width, 1)} cycles` }] : []),
            ...(unc?.calibration_engines !== undefined ? [{ k: "Interval calibration engines", v: unc.calibration_engines }] : []),
            { k: "Model", v: <span className="font-mono text-xs">{model.family} · {model.version.slice(-6)}</span> },
          ]} />
          {model.limitations && <Note tone="warn"><b>Stated limitations:</b> {model.limitations}</Note>}
          <p className="text-xs text-slate-500">
            An error of about {h?.rmse !== undefined ? fmtNum(h.rmse, 0) : "–"} cycles (RMSE) is what the model made at the last observed cycle of the test engines; at other cycles the error can differ, and these numbers do not transfer to real engines or to the factory machines.{" "}
            <Link href="/app/analytics?tab=models" className="underline">Full evaluation report</Link>
            {ev.error && isForbidden(ev.error) ? " (your role cannot open evaluation reports)" : ""}.
          </p>
          <Badge tone="slate">dataset: {model.dataset}</Badge>
        </div>
      )}
    </Card>
  );
}
