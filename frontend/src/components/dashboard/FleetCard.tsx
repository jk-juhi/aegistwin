"use client";
import Link from "next/link";
import { AlarmDot, RiskBadge, StatusPill } from "@/components/asset";
import { HealthBar } from "@/components/ui";
import { cn, fmtNum } from "@/lib/format";
import { AlarmTag, ScoreSpark, ZoneBadge } from "./common";
import { SENSOR_BY_KEY, deviation, deviationTone, fmtDev, toneText, type FleetAsset, type SensorKey } from "./fleet";

const CARD_SENSORS: SensorKey[] = ["temperature_c", "vibration_mms", "energy_kw"];

export function SensorMini({ a, k }: { a: FleetAsset; k: SensorKey }) {
  const def = SENSOR_BY_KEY[k];
  const v = a.sensors[k];
  const dev = deviation(def, v, a.rated, a.ambient);
  const tone = deviationTone(a.status === "running" ? dev : null);
  return (
    <div className="min-w-0" title={dev === null ? def.label : `${def.label}: ${fmtDev(dev)} vs rated${k === "temperature_c" ? " temperature rise above ambient" : ""}`}>
      <div className="text-[10px] uppercase tracking-wide text-slate-500">{def.short}</div>
      <div className={cn("truncate text-sm font-medium tabular-nums", toneText[tone])}>
        {fmtNum(v, def.digits)}
        <span className="ml-0.5 text-[10px] font-normal text-slate-500">{def.unit}</span>
      </div>
    </div>
  );
}

/** One card per machine: status, health, anomaly / failure risk, three live sensors and a 2-minute anomaly trend. */
export function FleetCard({ a, series }: { a: FleetAsset; series: (number | null)[] | undefined }) {
  const scored = !a.warmingUp && a.status === "running" && a.anomaly !== null;
  const stopped = a.status !== null && a.status !== "running";
  return (
    <Link
      href={`/app/machines/${encodeURIComponent(a.id)}`}
      className={cn(
        "group block rounded-xl border bg-ink-850/80 p-3.5 shadow-sm transition hover:bg-ink-800/80",
        a.alarm ? "border-rose-500/60 ring-1 ring-rose-500/30" : "border-ink-700/70 hover:border-ink-600",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-white group-hover:underline">{a.name}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
            <span className="font-mono">{a.id}</span>
            <ZoneBadge zone={a.zone} />
          </div>
        </div>
        <AlarmDot active={a.alarm} className="mt-1 shrink-0" />
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <StatusPill status={a.status} warmingUp={a.warmingUp} />
        <AlarmTag active={a.alarm} />
        {a.warmingUp ? null : a.risk !== null ? <RiskBadge band={a.band} value={a.risk} /> : null}
        {a.risk !== null && !a.warmingUp && <span className="text-[10px] text-slate-500">failure risk</span>}
      </div>

      <div className="mt-3">
        <div className="mb-1 flex items-baseline justify-between text-[11px]">
          <span className="text-slate-400">Health</span>
          <span className="font-medium tabular-nums text-slate-200">{a.health ? fmtNum(a.health.score, 0) : "–"}<span className="text-slate-500"> / 100</span></span>
        </div>
        <HealthBar value={a.health?.score} />
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        {CARD_SENSORS.map((k) => (
          <SensorMini key={k} a={a} k={k} />
        ))}
      </div>

      <div className="mt-3 flex items-end justify-between gap-3 border-t border-ink-700/60 pt-2.5">
        <div className="shrink-0">
          <div className="text-[10px] uppercase tracking-wide text-slate-500">Anomaly</div>
          <div className={cn("text-sm font-medium tabular-nums", scored ? (a.anomaly! >= 0.8 ? "text-rose-300" : a.anomaly! >= 0.5 ? "text-amber-300" : "text-slate-100") : "text-slate-500")}>
            {a.warmingUp ? "warming up" : stopped ? "not scored" : scored ? a.anomaly!.toFixed(2) : "–"}
          </div>
        </div>
        <div className="min-w-0 flex-1">{series && series.length > 1 ? <ScoreSpark values={series} /> : <div className="h-7" />}</div>
      </div>
      {!a.live && <div className="mt-1.5 text-[10px] text-slate-500">last polled value</div>}
    </Link>
  );
}
