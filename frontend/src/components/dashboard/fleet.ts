"use client";
// Shared helpers for the operations pages (dashboard, machines list, machine detail): asset kinds, sensor definitions, rated-value deviation
// and a hook that merges the polled /api/assets list with the live WebSocket frame (falling back to polling when the socket is down).
import { useMemo } from "react";
import { ApiError } from "@/lib/api";
import { useFetch } from "@/lib/hooks";
import { useLive, type FrameAsset, type LiveStatus, type TelemetryFrame } from "@/lib/live";
import type { AssetSummary } from "@/lib/types";

/**
 * Values that mirror the backend configuration (backend/src/aegistwin/core/config.py and ml/artifacts.py). The API does not expose them,
 * so they are documented here in one place. They are only used to draw reference lines and explanatory text – never to compute a score.
 */
export const ENGINE_RULES = {
  anomalyThreshold: 0.5, // normalised anomaly score: 0.5 == the detector's operating threshold
  alarmCut: 0.8, // alarm rule: >= alarmHits of the last alarmWindow one-second decisions with score >= alarmCut
  alarmHits: 8,
  alarmWindow: 12,
  riskMedium: 0.15, // failure-risk bands
  riskHigh: 0.5,
  warmupSeconds: 20,
  explainFrom: 0.3, // the UI shows the anomaly explanation from this score (or whenever an alarm is active)
} as const;

export const isMachineKind = (kind: string) => kind === "machine" || kind === "robot";
export const KIND_LABEL: Record<string, string> = {
  machine: "Machine",
  robot: "Robot",
  plc: "PLC",
  network: "Network device",
  server: "Server / workstation",
  cloud: "Cloud service",
};
export const kindLabel = (k: string) => KIND_LABEL[k] ?? k;

export type SensorKey = "temperature_c" | "vibration_mms" | "pressure_bar" | "rpm" | "energy_kw" | "torque_nm" | "humidity_pct" | "tool_wear_min";
export interface SensorDef {
  key: SensorKey;
  label: string;
  short: string;
  unit: string;
  digits: number;
  /** key inside `asset.rated` (temperature uses ambient + rated_temp_rise_c) */
  ratedKey?: string;
}
export const SENSORS: SensorDef[] = [
  { key: "temperature_c", label: "Temperature", short: "Temp", unit: "°C", digits: 1, ratedKey: "rated_temp_rise_c" },
  { key: "vibration_mms", label: "Vibration", short: "Vib", unit: "mm/s", digits: 2, ratedKey: "rated_vibration_mms" },
  { key: "pressure_bar", label: "Pressure", short: "Press", unit: "bar", digits: 2, ratedKey: "rated_pressure_bar" },
  { key: "rpm", label: "Speed", short: "RPM", unit: "rpm", digits: 0, ratedKey: "rated_rpm" },
  { key: "energy_kw", label: "Power draw", short: "Power", unit: "kW", digits: 2, ratedKey: "rated_energy_kw" },
  { key: "torque_nm", label: "Torque", short: "Torque", unit: "N·m", digits: 1, ratedKey: "rated_torque_nm" },
  { key: "humidity_pct", label: "Humidity", short: "Humid.", unit: "%", digits: 1 },
  { key: "tool_wear_min", label: "Tool wear", short: "Wear", unit: "min", digits: 0 },
];
export const SENSOR_BY_KEY = Object.fromEntries(SENSORS.map((s) => [s.key, s])) as Record<SensorKey, SensorDef>;

/** Rated (design) value of a sensor, or null if none exists. Temperature = ambient + rated rise (the model's feature is the rise above ambient). */
export function ratedValue(def: SensorDef, rated: Record<string, number> | undefined, ambient: number | null | undefined): number | null {
  if (!rated || !def.ratedKey) return null;
  const r = rated[def.ratedKey];
  if (r === undefined || r === null) return null;
  if (def.key === "temperature_c") return ambient === null || ambient === undefined ? null : ambient + r;
  return r;
}

/** Fractional deviation from rated (0.1 = +10 %). Temperature is expressed relative to the rated rise above ambient, like the anomaly model's feature. */
export function deviation(def: SensorDef, value: number | null | undefined, rated: Record<string, number> | undefined, ambient: number | null | undefined): number | null {
  if (value === null || value === undefined || !rated || !def.ratedKey) return null;
  const r = rated[def.ratedKey];
  if (!r) return null;
  if (def.key === "temperature_c") return ambient === null || ambient === undefined ? null : (value - ambient) / r - 1;
  return value / r - 1;
}

/** Display aid only (not a model output): >25 % from rated = amber, >60 % = red. */
export function deviationTone(dev: number | null): "ok" | "warn" | "bad" | "none" {
  if (dev === null) return "none";
  const a = Math.abs(dev);
  return a > 0.6 ? "bad" : a > 0.25 ? "warn" : "ok";
}
export const toneText = { ok: "text-slate-100", warn: "text-amber-300", bad: "text-rose-300", none: "text-slate-100" } as const;

export const fmtDev = (d: number | null) => {
  if (d === null) return "–";
  const p = Math.round(Math.abs(d * 100));
  return p === 0 ? "0 %" : `${d >= 0 ? "+" : "−"}${p} %`;
};

export interface FleetAsset {
  id: string;
  name: string;
  kind: string;
  zone: string;
  criticality: number;
  tags: string[];
  isMachine: boolean;
  status: string | null;
  warmingUp: boolean;
  alarm: boolean;
  anomaly: number | null;
  risk: number | null;
  band: string | null;
  /** decaying 0..1 indicator of recent security events on this asset */
  security: number;
  health: AssetSummary["health"];
  sensors: Partial<Record<SensorKey, number>>;
  ambient: number | null;
  rated?: Record<string, number>;
  /** true when the values come from the live WebSocket frame, false when they are from the last /api/assets poll */
  live: boolean;
  summary: AssetSummary;
}

export function mergeAsset(a: AssetSummary, fa: FrameAsset | undefined, sec: number | undefined, online: boolean): FleetAsset {
  const r = a.reading;
  const useFrame = online && !!fa;
  const sensors: Partial<Record<SensorKey, number>> = {};
  const src = useFrame ? fa : r;
  if (src) for (const s of SENSORS) sensors[s.key] = (src as unknown as Record<string, number>)[s.key];
  return {
    id: a.id,
    name: a.name,
    kind: a.kind,
    zone: a.zone,
    criticality: a.criticality,
    tags: a.tags ?? [],
    isMachine: isMachineKind(a.kind),
    status: useFrame ? fa.status : (r?.status ?? null),
    warmingUp: useFrame ? fa.warming_up : !!r?.warming_up,
    alarm: useFrame ? fa.alarm : a.alarm,
    anomaly: useFrame ? fa.anomaly_score : a.anomaly_score,
    risk: useFrame ? fa.failure_risk : a.failure_risk,
    band: useFrame ? fa.risk_band : a.risk_band,
    security: online && sec !== undefined ? sec : online ? 0 : a.security_level,
    health: a.health,
    sensors,
    ambient: r?.ambient_temp_c ?? null,
    rated: a.rated,
    live: useFrame,
    summary: a,
  };
}

export interface Fleet {
  assets: FleetAsset[];
  machines: FleetAsset[];
  others: FleetAsset[];
  loading: boolean;
  error: Error | null;
  reload: () => void;
  online: boolean;
  status: LiveStatus;
  frame: TelemetryFrame | null;
  history: TelemetryFrame[];
  /** server time of the last successful /api/assets poll */
  polledAt: number | null;
}

/** All assets, merged with the live frame (1 Hz) when the socket is open, otherwise refreshed by polling /api/assets every 2.5 s. */
export function useFleet(): Fleet {
  const { status, frame, history } = useLive();
  const online = status === "open";
  const { data, error, loading, reload } = useFetch<{ assets: AssetSummary[]; server_time: number }>("/assets", undefined, { intervalMs: online ? 5000 : 2500 });
  const assets = useMemo(() => {
    if (!data) return [];
    const fm = new Map((frame?.assets ?? []).map((x) => [x.asset_id, x]));
    return data.assets.map((a) => mergeAsset(a, fm.get(a.id), frame?.security?.[a.id], online));
  }, [data, frame, online]);
  const machines = useMemo(() => assets.filter((a) => a.isMachine), [assets]);
  const others = useMemo(() => assets.filter((a) => !a.isMachine), [assets]);
  return { assets, machines, others, loading: loading && !data, error, reload, online, status, frame, history, polledAt: data?.server_time ?? null };
}

/** Per-asset anomaly-score series from the live history buffer (null while warming up / not scored). */
export function buildScoreSeries(history: TelemetryFrame[]): Map<string, (number | null)[]> {
  const m = new Map<string, (number | null)[]>();
  for (const f of history) {
    for (const a of f.assets) {
      let arr = m.get(a.asset_id);
      if (!arr) m.set(a.asset_id, (arr = []));
      arr.push(a.warming_up || a.status !== "running" ? null : a.anomaly_score);
    }
  }
  return m;
}

export const isForbidden = (e: unknown) => e instanceof ApiError && e.status === 403;
export const isNotFound = (e: unknown) => e instanceof ApiError && e.status === 404;
