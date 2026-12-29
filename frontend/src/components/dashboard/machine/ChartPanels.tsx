"use client";
import { useMemo, useState, type ReactNode } from "react";
import { COLORS, TimeSeries } from "@/components/charts";
import { Card, Empty, Spinner } from "@/components/ui";
import { cn, fmtNum } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import { QueryError } from "../common";
import { ENGINE_RULES, SENSORS, SENSOR_BY_KEY, type SensorKey } from "../fleet";
import { thinMax } from "./shared";

function Chips<T extends string>({ items, value, onChange, label }: { items: { key: T; label: string }[]; value: T; onChange: (k: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1">
      {items.map((i) => (
        <button
          key={i.key}
          role="radio"
          aria-checked={value === i.key}
          onClick={() => onChange(i.key)}
          className={cn("rounded-full px-2.5 py-1 text-xs ring-1 ring-inset transition", value === i.key ? "bg-brand-500/20 text-white ring-brand-400/50" : "text-slate-400 ring-ink-600 hover:text-white")}
        >
          {i.label}
        </button>
      ))}
    </div>
  );
}

interface TelemetryResp {
  minutes: number;
  bucket_s: number;
  points: ({ t: number; status: string; ambient_temp_c: number } & Record<SensorKey, number>)[];
}

/** Telemetry chart with sensor selector. The range is controlled by the page so all charts share it. */
export function TelemetryPanel({ id, rated, minutes, rangeControl }: { id: string; rated?: Record<string, number>; minutes: number; rangeControl: ReactNode }) {
  const [sensor, setSensor] = useState<SensorKey>("temperature_c");
  const { data, error, loading, reload } = useFetch<TelemetryResp>(`/assets/${encodeURIComponent(id)}/telemetry`, { minutes }, { intervalMs: 10000 });
  const def = SENSOR_BY_KEY[sensor];

  const { rows, stats, notRunning } = useMemo(() => {
    const pts = data?.points ?? [];
    const rise = rated?.rated_temp_rise_c;
    const r = def.ratedKey ? rated?.[def.ratedKey] : undefined;
    const rows = pts.map((p) => ({
      t: p.t,
      value: p[sensor] ?? null,
      // temperature is judged against ambient + rated rise (ambient changes slowly), everything else against the constant rated value
      rated: sensor === "temperature_c" ? (rise !== undefined && p.ambient_temp_c !== null ? p.ambient_temp_c + rise : null) : (r ?? null),
    }));
    const vals = rows.map((x) => x.value).filter((v): v is number => v !== null);
    const stats = vals.length ? { latest: vals[vals.length - 1], min: Math.min(...vals), max: Math.max(...vals), avg: vals.reduce((s, v) => s + v, 0) / vals.length } : null;
    return { rows, stats, notRunning: pts.filter((p) => p.status !== "running").length };
  }, [data, sensor, rated, def]);

  const hasRated = rows.some((r) => r.rated !== null);
  return (
    <Card
      title="Telemetry"
      subtitle={`Simulated sensor readings, averaged into ${data?.bucket_s ?? "–"} s buckets. Dashed line = rated value${sensor === "temperature_c" ? " (ambient + rated temperature rise)" : ""}.`}
      actions={rangeControl}
    >
      <div className="mb-3">
        <Chips label="Sensor" items={SENSORS.map((s) => ({ key: s.key, label: s.label }))} value={sensor} onChange={setSensor} />
      </div>
      {loading && !data ? (
        <Spinner />
      ) : error && !data ? (
        <QueryError error={error} what="telemetry" retry={reload} />
      ) : rows.length < 2 ? (
        <Empty>Not enough telemetry stored for this window yet – the simulator only keeps data while it runs.</Empty>
      ) : (
        <>
          <TimeSeries
            data={rows as Record<string, number | null>[]}
            series={[{ key: "value", label: `${def.label} (${def.unit})`, color: COLORS.brand }, ...(hasRated ? [{ key: "rated", label: "Rated", color: COLORS.muted, dashed: true }] : [])]}
            height={240}
          />
          {stats && (
            <dl className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              {([["Latest", stats.latest], ["Min", stats.min], ["Average", stats.avg], ["Max", stats.max]] as const).map(([k, v]) => (
                <div key={k} className="rounded-lg bg-ink-900/60 px-2.5 py-1.5">
                  <dt className="text-slate-500">{k}</dt>
                  <dd className="tabular-nums text-slate-100">{fmtNum(v, def.digits + 1)} <span className="text-slate-500">{def.unit}</span></dd>
                </div>
              ))}
            </dl>
          )}
          {notRunning > 0 && <p className="mt-2 text-[11px] text-slate-500">The machine was not in status “running” in {notRunning} of {rows.length} time buckets of this window (idle, maintenance or fault) – values then reflect that state.</p>}
        </>
      )}
    </Card>
  );
}

interface PredResp { predictions: { ts: number; task: string; score: number; label: string }[] }

/** Anomaly score (1 Hz) and failure risk (every ~5 s) history with the thresholds the backend uses. */
export function PredictionPanel({ id, minutes }: { id: string; minutes: number }) {
  const eid = encodeURIComponent(id);
  const anomMinutes = Math.min(minutes, 15); // the anomaly score is stored every second; 15 min keeps the payload small
  const an = useFetch<PredResp>(`/assets/${eid}/predictions`, { task: "anomaly", minutes: anomMinutes, limit: 2000 }, { intervalMs: 15000 });
  const rk = useFetch<PredResp>(`/assets/${eid}/predictions`, { task: "failure_risk", minutes, limit: 2000 }, { intervalMs: 15000 });
  const anomRows = useMemo(() => thinMax((an.data?.predictions ?? []).map((p) => ({ t: p.ts, score: p.score })), "score", 360), [an.data]);
  const riskRows = useMemo(() => thinMax((rk.data?.predictions ?? []).map((p) => ({ t: p.ts, risk: p.score })), "risk", 360), [rk.data]);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card
        title="Anomaly score"
        subtitle={`Last ${anomMinutes} min${minutes > anomMinutes ? " (capped for payload size)" : ""}. Alarm rule: ≥ ${ENGINE_RULES.alarmHits} of the last ${ENGINE_RULES.alarmWindow} one-second scores ≥ ${ENGINE_RULES.alarmCut}.`}
      >
        {an.loading && !an.data ? (
          <Spinner />
        ) : an.error && !an.data ? (
          <QueryError error={an.error} what="anomaly history" retry={an.reload} />
        ) : anomRows.length < 2 ? (
          <Empty>No anomaly scores stored for this window (the machine is only scored while running and after warm-up).</Empty>
        ) : (
          <TimeSeries
            data={anomRows}
            series={[{ key: "score", label: "Anomaly score", color: COLORS.ops }]}
            yDomain={[0, 1]}
            height={200}
            thresholds={[
              { y: ENGINE_RULES.anomalyThreshold, label: "threshold 0.5", color: COLORS.muted },
              { y: ENGINE_RULES.alarmCut, label: "alarm cut 0.8", color: COLORS.bad },
            ]}
          />
        )}
      </Card>
      <Card title="Failure risk" subtitle={`Last ${minutes} min, one value about every 5 s. Bands: medium ≥ ${ENGINE_RULES.riskMedium * 100} %, high ≥ ${ENGINE_RULES.riskHigh * 100} %. Model trained on synthetic AI4I data – demonstration only.`}>
        {rk.loading && !rk.data ? (
          <Spinner />
        ) : rk.error && !rk.data ? (
          <QueryError error={rk.error} what="failure-risk history" retry={rk.reload} />
        ) : riskRows.length < 2 ? (
          <Empty>No failure-risk scores stored for this window yet.</Empty>
        ) : (
          <TimeSeries
            data={riskRows}
            series={[{ key: "risk", label: "Failure risk", color: COLORS.sec }]}
            yDomain={[0, 1]}
            height={200}
            thresholds={[
              { y: ENGINE_RULES.riskMedium, label: "medium 15 %", color: COLORS.ops },
              { y: ENGINE_RULES.riskHigh, label: "high 50 %", color: COLORS.bad },
            ]}
          />
        )}
      </Card>
    </div>
  );
}

export function RangeChips({ value, onChange }: { value: number; onChange: (m: 5 | 15 | 60) => void }) {
  return <Chips label="Time range" items={[{ key: "5", label: "5 min" }, { key: "15", label: "15 min" }, { key: "60", label: "60 min" }]} value={String(value)} onChange={(k) => onChange(Number(k) as 5 | 15 | 60)} />;
}

export { Chips };
