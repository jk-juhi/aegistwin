"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Forbidden, isForbidden, Note, ValueBar, bandTone, featureLabel } from "./common";
import { RiskBadge } from "@/components/asset";
import { Badge, Button, Card, ErrorBox, Spinner } from "@/components/ui";
import { post } from "@/lib/api";
import { cn, fmtNum } from "@/lib/format";
import type { PdmInputs, PdmPrediction } from "./types";

// Slider spans = observed range of the AI4I 2020 training data (data quality report /api/public/data-quality/ai4i2020).
// The number fields accept anything the API accepts (see `API` below); values outside the training range are flagged as extrapolation.
const TRAIN = { air_temp_k: [295.3, 304.5], process_temp_k: [305.7, 313.8], rpm: [1168, 2886], torque_nm: [3.8, 76.6], tool_wear_min: [0, 253] } as const;
const API = { air_temp_k: [250, 350], process_temp_k: [250, 400], rpm: [0, 10000], torque_nm: [0, 500], tool_wear_min: [0, 1000] } as const;
const SLIDER = { air_temp_k: [294, 306, 0.1], process_temp_k: [304, 315, 0.1], rpm: [1000, 3000, 10], torque_nm: [0, 80, 0.5], tool_wear_min: [0, 260, 1] } as const;
type NumKey = keyof typeof TRAIN;
const FIELDS: { key: NumKey; label: string; unit: string }[] = [
  { key: "air_temp_k", label: "Air temperature", unit: "K" },
  { key: "process_temp_k", label: "Process temperature", unit: "K" },
  { key: "rpm", label: "Rotational speed", unit: "rpm" },
  { key: "torque_nm", label: "Torque", unit: "Nm" },
  { key: "tool_wear_min", label: "Tool wear", unit: "min" },
];

// Presets were run against the live endpoint before being added (healthy → low band; the other three → high band, dominated by the named feature).
const PRESETS: { key: string; label: string; hint: string; v: PdmInputs }[] = [
  { key: "healthy", label: "Healthy", hint: "Mid-range operating point with low wear.", v: { type: "M", air_temp_k: 298.5, process_temp_k: 309.5, rpm: 1500, torque_nm: 40, tool_wear_min: 50 } },
  { key: "overstrain", label: "Overstrain", hint: "Type L, high tool wear × torque (12 600 min·Nm). The AI4I data labels wear × torque above ~11 000 for type L as an overstrain failure.", v: { type: "L", air_temp_k: 300, process_temp_k: 310.5, rpm: 1400, torque_nm: 60, tool_wear_min: 210 } },
  { key: "heat", label: "Heat dissipation", hint: "Process − air temperature only 7.5 K at low speed (1300 rpm). The AI4I data labels a small temperature difference at low rpm as a heat-dissipation failure.", v: { type: "M", air_temp_k: 302, process_temp_k: 309.5, rpm: 1300, torque_nm: 45, tool_wear_min: 80 } },
  { key: "power", label: "Low power", hint: "Torque 20 Nm at 1200 rpm gives ≈2.5 kW mechanical power. The AI4I data labels power outside a fixed band as a power failure.", v: { type: "M", air_temp_k: 300, process_temp_k: 310.5, rpm: 1200, torque_nm: 20, tool_wear_min: 50 } },
];

function inRange(k: NumKey, v: number) {
  return Number.isFinite(v) && v >= API[k][0] && v <= API[k][1];
}

export function PdmWhatIf() {
  const [inp, setInp] = useState<PdmInputs>(PRESETS[0].v);
  const [preset, setPreset] = useState<string | null>("healthy");
  const [res, setRes] = useState<PdmPrediction | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(true);
  const seq = useRef(0);

  const invalid = useMemo(() => FIELDS.filter((f) => !inRange(f.key, inp[f.key])), [inp]);

  useEffect(() => {
    if (invalid.length) return;
    const id = ++seq.current;
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const r = await post<PdmPrediction>("/predictive-maintenance/predict", inp);
        if (id !== seq.current) return;
        setRes(r);
        setErr(null);
      } catch (e) {
        if (id !== seq.current) return;
        setErr(e);
      } finally {
        if (id === seq.current) setBusy(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [inp, invalid.length]);

  const set = <K extends keyof PdmInputs>(k: K, v: PdmInputs[K]) => { setInp((p) => ({ ...p, [k]: v })); setPreset(null); };
  const derived = {
    diff: inp.process_temp_k - inp.air_temp_k,
    power: (inp.torque_nm * inp.rpm * 2 * Math.PI) / 60,
    wt: inp.tool_wear_min * inp.torque_nm,
  };
  const outside = FIELDS.filter((f) => inRange(f.key, inp[f.key]) && (inp[f.key] < TRAIN[f.key][0] || inp[f.key] > TRAIN[f.key][1]));
  const activePreset = PRESETS.find((p) => p.key === preset);

  return (
    <div className="space-y-4">
      <Note tone="sim">
        <b>Model trained on the synthetic AI4I 2020 dataset</b> (UCI #601, 10 000 rows, failure labels follow explicit threshold rules). This is a what-if on the model, not a diagnosis of any machine, and the live machines in this demo are simulated. See{" "}
        <Link href="/app/analytics?tab=models" className="underline">Analytics → Models</Link> for its evaluation report and limitations.
      </Note>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card title="Operating point" subtitle="Inputs of POST /api/predictive-maintenance/predict (AI4I-style schema)">
          <div className="mb-4">
            <div className="mb-1.5 text-xs uppercase tracking-wider text-slate-400">Presets</div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Presets">
              {PRESETS.map((p) => (
                <Button key={p.key} size="sm" variant={preset === p.key ? "primary" : "secondary"} aria-pressed={preset === p.key} onClick={() => { setInp(p.v); setPreset(p.key); }}>{p.label}</Button>
              ))}
            </div>
            {activePreset && <p className="mt-2 text-xs text-slate-400">{activePreset.hint}</p>}
          </div>

          <fieldset className="mb-4">
            <legend className="mb-1.5 text-sm text-slate-300">Product quality type</legend>
            <div className="inline-flex rounded-lg bg-ink-900 p-1" role="radiogroup" aria-label="Product quality type">
              {(["L", "M", "H"] as const).map((t) => (
                <button key={t} role="radio" aria-checked={inp.type === t} onClick={() => set("type", t)} className={cn("rounded-md px-4 py-1.5 text-sm transition", inp.type === t ? "bg-ink-700 text-white" : "text-slate-400 hover:text-white")}>
                  {t}
                  <span className="ml-1 text-[11px] text-slate-500">{t === "L" ? "low" : t === "M" ? "medium" : "high"}</span>
                </button>
              ))}
            </div>
          </fieldset>

          <div className="space-y-4">
            {FIELDS.map((f) => {
              const [lo, hi, step] = SLIDER[f.key];
              const ok = inRange(f.key, inp[f.key]);
              return (
                <div key={f.key}>
                  <div className="mb-1 flex items-center justify-between gap-3">
                    <label htmlFor={`wi-${f.key}`} className="text-sm text-slate-300">{f.label} <span className="text-slate-500">({f.unit})</span></label>
                    <input
                      id={`wi-num-${f.key}`}
                      aria-label={`${f.label} value`}
                      type="number"
                      step={step}
                      value={Number.isFinite(inp[f.key]) ? inp[f.key] : ""}
                      onChange={(e) => set(f.key, e.target.value === "" ? NaN : Number(e.target.value))}
                      aria-invalid={!ok}
                      className={cn("w-28 rounded-lg border bg-ink-900 px-2 py-1 text-right text-sm tabular-nums text-slate-100 focus:border-brand-400 focus:outline-none", ok ? "border-ink-600" : "border-rose-500")}
                    />
                  </div>
                  <input
                    id={`wi-${f.key}`}
                    type="range"
                    min={lo}
                    max={hi}
                    step={step}
                    value={Math.min(hi, Math.max(lo, Number.isFinite(inp[f.key]) ? inp[f.key] : lo))}
                    onChange={(e) => set(f.key, Number(e.target.value))}
                    className="w-full accent-sky-400"
                  />
                  <div className="flex justify-between text-[10px] text-slate-500"><span>{lo}</span><span>AI4I training range {TRAIN[f.key][0]}–{TRAIN[f.key][1]}</span><span>{hi}</span></div>
                  {!ok && <p role="alert" className="mt-0.5 text-xs text-rose-300">The API accepts {API[f.key][0]}–{API[f.key][1]} {f.unit}.</p>}
                </div>
              );
            })}
          </div>

          <div className="mt-4 rounded-lg border border-ink-700 bg-ink-900/60 p-3">
            <div className="mb-1 text-xs uppercase tracking-wider text-slate-400">Derived inputs the model also sees (computed from your values)</div>
            <dl className="grid grid-cols-3 gap-2 text-xs">
              <div><dt className="text-slate-500">Process − air</dt><dd className="tabular-nums text-slate-100">{fmtNum(derived.diff, 1)} K</dd></div>
              <div><dt className="text-slate-500">Mechanical power</dt><dd className="tabular-nums text-slate-100">{fmtNum(derived.power, 0)} W</dd></div>
              <div><dt className="text-slate-500">Wear × torque</dt><dd className="tabular-nums text-slate-100">{fmtNum(derived.wt, 0)} min·Nm</dd></div>
            </dl>
          </div>
          {outside.length > 0 && (
            <Note tone="warn" className="mt-3">Outside the AI4I training range: {outside.map((f) => f.label.toLowerCase()).join(", ")}. The model extrapolates there; treat the result as unreliable.</Note>
          )}
        </Card>

        <Card title="Model output" subtitle="Updates as you change the inputs" actions={busy && !invalid.length ? <span className="text-xs text-slate-500" role="status">updating…</span> : null}>
          {invalid.length > 0 ? (
            <Note tone="warn">Fix the highlighted input before the model is queried.</Note>
          ) : err && !res ? (
            isForbidden(err) ? <Forbidden what="the what-if model" error={err} /> : <ErrorBox error={err} />
          ) : !res ? (
            <Spinner label="Querying the model…" />
          ) : (
            <div className="space-y-4" aria-live="polite">
              {err ? <ErrorBox error={err} /> : null}
              <div className="flex flex-wrap items-end gap-4">
                <div>
                  <div className="text-xs uppercase tracking-wider text-slate-400">Predicted failure probability</div>
                  <div className="text-4xl font-semibold tabular-nums text-white">{(res.failure_risk * 100).toFixed(1)}%</div>
                </div>
                <div className="pb-1.5 space-y-1">
                  <RiskBadge band={res.band} />
                  <div><Badge tone={res.above_operating_threshold ? "bad" : "ok"}>{res.above_operating_threshold ? "at/above operating threshold" : "below operating threshold"}</Badge></div>
                </div>
              </div>
              <div>
                <ValueBar value={res.failure_risk} tone={bandTone(res.band)} marker={res.operating_threshold} label="Predicted failure probability" className="h-3" />
                <div className="mt-1 flex justify-between text-[11px] text-slate-500"><span>0%</span><span>100%</span></div>
                <p className="text-[11px] text-slate-500">White marker = operating threshold {fmtNum(res.operating_threshold * 100, 1)}% (flagged as a failure at or above).</p>
              </div>

              <div>
                <h3 className="mb-1.5 text-sm font-medium text-slate-200">Contributing factors</h3>
                {res.contributors.length === 0 ? (
                  <p className="text-sm text-slate-400">No single input changes the prediction by more than 0.0001 compared with its training-set median.</p>
                ) : (
                  <ul className="space-y-2">
                    {res.contributors.map((c) => {
                      const up = c.effect > 0;
                      return (
                        <li key={c.feature} className="grid grid-cols-[minmax(0,12rem)_1fr_auto] items-center gap-3 text-xs">
                          <span className="truncate text-slate-200" title={featureLabel(c.feature)}>{featureLabel(c.feature)}<span className="ml-1 text-slate-500">= {fmtNum(c.value, 1)}</span></span>
                          <ValueBar value={Math.abs(c.effect)} tone={up ? "warn" : "ok"} label={`${c.feature} effect`} />
                          <span className="whitespace-nowrap tabular-nums text-slate-100"><span aria-hidden="true">{up ? "▲" : "▼"}</span> {c.direction} {up ? "+" : ""}{c.effect.toFixed(3)}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <p className="mt-2 text-xs text-slate-500">Effect = change in the predicted probability when that single input is replaced by its training-set median (occlusion); the top three are shown. It explains this model, it does not prove a physical cause.</p>
              </div>
              <p className="text-xs text-slate-500">Model <span className="font-mono">{res.model}</span> · server latency {fmtNum(res.latency_ms, 0)} ms</p>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
