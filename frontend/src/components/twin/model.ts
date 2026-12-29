// Shared, framework-free model for the digital twin: asset shapes, relation styles, visual-state derivation and graph helpers.
// Used by both the 3D scene and the 2D SVG fallback so they always agree on colours and states.
import type { FrameAsset, LiveScenario, TelemetryFrame } from "@/lib/live";
import type { AssetSummary } from "@/lib/types";

export type TwinAsset = Omit<AssetSummary, "profile"> & { profile: string | null };
export interface TwinLink { source: string; target: string; relation: string }
export interface IncidentSummary {
  id: string;
  title: string;
  status: string;
  severity: string;
  verdict: string | null;
  primary_asset_id: string | null;
  updated_at?: string | number | null;
  created_at?: string | number | null;
  summary?: string | null;
}
export const OPEN_INCIDENT_STATUSES = ["open", "investigating", "contained"];

// ------------------------------------------------------------------------------------------------------------ shapes
export type Shape = "machine" | "plc" | "switch" | "firewall" | "gateway" | "hmi" | "historian" | "cloud_hub" | "cloud_db" | "cloud_ml" | "generic";

export const isMachine = (a: Pick<TwinAsset, "kind">) => a.kind === "machine" || a.kind === "robot";

export function shapeOf(a: Pick<TwinAsset, "id" | "name" | "kind">): Shape {
  if (isMachine(a)) return "machine";
  const s = `${a.id} ${a.name}`.toLowerCase();
  switch (a.kind) {
    case "plc":
      return "plc";
    case "network":
      if (/\bfw\b|fw-|firewall/.test(s)) return "firewall";
      if (/\bgw\b|gw-|gateway/.test(s)) return "gateway";
      return "switch";
    case "server":
      if (/hist|data/.test(s)) return "historian";
      if (/hmi|workstation|operator/.test(s)) return "hmi";
      return "historian";
    case "cloud":
      if (/-db|database|time-series/.test(s)) return "cloud_db";
      if (/-ml|inference|model/.test(s)) return "cloud_ml";
      return "cloud_hub";
    default:
      return "generic";
  }
}

export const SHAPE_INFO: Record<Shape, { label: string; color: string }> = {
  machine: { label: "Machine", color: "#94a3b8" },
  plc: { label: "PLC", color: "#38bdf8" },
  switch: { label: "Network switch", color: "#2dd4bf" },
  firewall: { label: "Firewall", color: "#f472b6" },
  gateway: { label: "Gateway", color: "#818cf8" },
  hmi: { label: "HMI workstation", color: "#cbd5e1" },
  historian: { label: "Data historian", color: "#67e8f9" },
  cloud_hub: { label: "Cloud service (hub)", color: "#e0f2fe" },
  cloud_db: { label: "Cloud database", color: "#bae6fd" },
  cloud_ml: { label: "Cloud inference", color: "#ddd6fe" },
  generic: { label: "Node", color: "#94a3b8" },
};

/** Height (m) of each IT/OT layer above the factory floor. Unknown zones fall back by asset kind. */
const LAYER_BY_ZONE: Record<string, number> = { "OT-Control": 2.8, "OT-Network": 4.8, Cloud: 7.6 };
const LAYER_BY_KIND: Record<string, number> = { plc: 2.8, network: 4.8, server: 4.8, cloud: 7.6 };
export const layerY = (a: Pick<TwinAsset, "zone" | "kind">) => LAYER_BY_ZONE[a.zone] ?? LAYER_BY_KIND[a.kind] ?? 3;

/** Approximate bounding box [w, h, d] of each machine model, used for hit areas, halos and link anchors. */
export const MODEL_DIMS: Record<string, [number, number, number]> = {
  cnc: [3.4, 2.6, 2.8],
  press: [3.0, 3.8, 2.6],
  conveyor: [5.6, 1.3, 1.6],
  robot: [2.4, 3.4, 2.4],
  oven: [3.6, 2.8, 2.8],
  compressor: [3.4, 2.2, 2.0],
  packaging: [3.4, 2.4, 3.0],
  pump: [2.6, 1.6, 1.8],
};
export const dimsOf = (a: Pick<TwinAsset, "profile">): [number, number, number] => MODEL_DIMS[a.profile ?? ""] ?? [3, 2.4, 3];
export const PROFILE_LABEL: Record<string, string> = { cnc: "CNC mill", press: "Hydraulic press", conveyor: "Conveyor", robot: "Robot arm", oven: "Oven", compressor: "Compressor", packaging: "Packaging unit", pump: "Pump" };

/** World-space anchor [x,y,z] where links attach to an asset. */
export function anchorOf(a: TwinAsset): [number, number, number] {
  if (isMachine(a)) return [a.pos[0], Math.min(dimsOf(a)[1], 3) * 0.8, a.pos[1]];
  return [a.pos[0], layerY(a) + 0.5, a.pos[1]];
}

// ------------------------------------------------------------------------------------------------------------ relations
export interface RelStyle { label: string; color: string; width: number; dash: [number, number] | null; physical: boolean; flow: number; hint: string }
export const RELATIONS: Record<string, RelStyle> = {
  controls: { label: "Controls", color: "#38bdf8", width: 1.6, dash: null, physical: false, flow: 0, hint: "PLC controls the machine" },
  network: { label: "Network", color: "#2dd4bf", width: 1.5, dash: null, physical: false, flow: 0, hint: "OT/IT network connection" },
  engineering_access: { label: "Engineering access", color: "#f472b6", width: 1.5, dash: [0.7, 0.45], physical: false, flow: 0, hint: "Workstation can reconfigure the PLC" },
  streams_to: { label: "Streams to", color: "#a3e635", width: 1.6, dash: [0.9, 0.5], physical: false, flow: 1.4, hint: "Telemetry streamed towards the cloud" },
  replicates_via: { label: "Replicates via", color: "#67e8f9", width: 1.4, dash: [0.25, 0.4], physical: false, flow: 0.8, hint: "Historian data replicated through the gateway" },
  coolant_supply: { label: "Coolant supply", color: "#3b82f6", width: 2.4, dash: [1.0, 0.5], physical: true, flow: 1.0, hint: "Physical coolant pipe" },
  air_supply: { label: "Compressed air", color: "#cbd5e1", width: 2.2, dash: [0.6, 0.45], physical: true, flow: 1.0, hint: "Physical compressed-air line" },
  material_flow: { label: "Material flow", color: "#fb923c", width: 2.4, dash: [0.5, 0.4], physical: true, flow: 1.6, hint: "Workpieces move from the conveyor to the robot" },
};
export const FALLBACK_REL: RelStyle = { label: "Link", color: "#94a3b8", width: 1.4, dash: null, physical: false, flow: 0, hint: "" };
export const relOf = (r: string): RelStyle => RELATIONS[r] ?? { ...FALLBACK_REL, label: r.replace(/_/g, " ") };

// ------------------------------------------------------------------------------------------------------------ tones
export type Tone = "ok" | "warn" | "alarm" | "idle" | "warming" | "offline";
export const TONE_COLOR: Record<Tone, string> = { ok: "#34d399", warn: "#fbbf24", alarm: "#fb7185", idle: "#64748b", warming: "#38bdf8", offline: "#475569" };
export const TONE_LABEL: Record<Tone, string> = { ok: "Normal", warn: "Watch", alarm: "Alarm", idle: "Idle / stopped", warming: "Warming up", offline: "No data" };
export const SECURITY_COLOR = "#a78bfa";
export const INCIDENT_COLOR = "#e0f2fe";

export interface Vis {
  tone: Tone;
  status: string;
  /** rpm / rated rpm, 0 when not running */
  speed: number;
  /** vibration / rated vibration */
  vib: number;
  /** (temp - ambient) / rated rise */
  heat: number;
  /** pressure / rated pressure */
  pres: number;
  sec: number;
  alarm: boolean;
  warming: boolean;
  anomaly: number | null;
  risk: number | null;
  band: string | null;
  incident: boolean;
  impacted: boolean;
}
export const EMPTY_VIS: Vis = { tone: "offline", status: "–", speed: 0, vib: 0, heat: 0, pres: 0, sec: 0, alarm: false, warming: false, anomaly: null, risk: null, band: null, incident: false, impacted: false };

/** The last REST snapshot of an asset as a frame-like record (used before / without the WebSocket). */
export function liveFromSummary(a: TwinAsset): FrameAsset | undefined {
  const r = a.reading;
  if (!r) return undefined;
  return {
    asset_id: a.id, status: r.status, maintenance_status: r.maintenance_status, temperature_c: r.temperature_c, vibration_mms: r.vibration_mms, pressure_bar: r.pressure_bar, rpm: r.rpm,
    energy_kw: r.energy_kw, humidity_pct: r.humidity_pct, torque_nm: r.torque_nm, tool_wear_min: r.tool_wear_min, warming_up: r.warming_up, anomaly_score: a.anomaly_score,
    alarm: a.alarm, failure_risk: a.failure_risk, risk_band: a.risk_band,
  };
}

const ratio = (v: number, rated: number | undefined, fallback: number) => v / (rated && rated > 0 ? rated : fallback);

export function deriveVis(a: TwinAsset, fa: FrameAsset | undefined, sec: number): Vis {
  const base = { ...EMPTY_VIS, sec };
  if (!isMachine(a)) return base;
  if (!fa) return base;
  const rated = a.rated ?? {};
  const running = fa.status === "running";
  const anomaly = fa.anomaly_score;
  const alarm = !!fa.alarm || fa.status === "fault" || (anomaly !== null && anomaly >= 0.7);
  const watch = fa.risk_band === "high" || fa.risk_band === "medium" || (anomaly !== null && anomaly >= 0.4) || fa.maintenance_status === "due" || fa.maintenance_status === "overdue";
  let tone: Tone;
  if (fa.warming_up) tone = "warming";
  else if (alarm) tone = "alarm";
  else if (!running) tone = "idle";
  else tone = watch ? "warn" : "ok";
  const ambient = a.reading?.ambient_temp_c ?? 24;
  return {
    tone, status: fa.status, speed: running ? Math.max(0, Math.min(1.6, ratio(fa.rpm, rated.rated_rpm, 1500))) : Math.max(0, Math.min(0.2, ratio(fa.rpm, rated.rated_rpm, 1500))),
    vib: Math.max(0, ratio(fa.vibration_mms, rated.rated_vibration_mms, 2)), heat: Math.max(0, ratio(fa.temperature_c - ambient, rated.rated_temp_rise_c, 10)),
    pres: Math.max(0, ratio(fa.pressure_bar, rated.rated_pressure_bar, 5)), sec, alarm, warming: !!fa.warming_up, anomaly, risk: fa.failure_risk, band: fa.risk_band, incident: false, impacted: false,
  };
}

/** Thermal ramp for the "heat colouring" layer: 0 = cold (blue), 1 = rated rise (green), 1.5 = yellow, >=2.2 = red. Returns an sRGB hex string. */
const HEAT_STOPS: [number, [number, number, number]][] = [
  [0, [59, 130, 246]], [0.55, [34, 211, 238]], [1.0, [52, 211, 153]], [1.5, [250, 204, 21]], [2.2, [239, 68, 68]],
];
export function heatRgb(h: number, out: [number, number, number] = [0, 0, 0]): [number, number, number] {
  const x = Math.max(0, Math.min(2.2, h));
  for (let i = 1; i < HEAT_STOPS.length; i++) {
    const [x1, c1] = HEAT_STOPS[i];
    if (x <= x1) {
      const [x0, c0] = HEAT_STOPS[i - 1];
      const t = (x - x0) / (x1 - x0);
      out[0] = c0[0] + (c1[0] - c0[0]) * t;
      out[1] = c0[1] + (c1[1] - c0[1]) * t;
      out[2] = c0[2] + (c1[2] - c0[2]) * t;
      return out;
    }
  }
  const last = HEAT_STOPS[HEAT_STOPS.length - 1][1];
  out[0] = last[0]; out[1] = last[1]; out[2] = last[2];
  return out;
}
export const heatCss = (h: number) => {
  const [r, g, b] = heatRgb(h);
  return `rgb(${r | 0} ${g | 0} ${b | 0})`;
};

// ------------------------------------------------------------------------------------------------------------ graph helpers
export const CYBER_RELATIONS = new Set(["controls", "network", "engineering_access", "streams_to", "replicates_via"]);

export interface Neighbour { id: string; relation: string; direction: "out" | "in"; linkIndex: number }
export function neighboursOf(id: string, links: TwinLink[]): Neighbour[] {
  const out: Neighbour[] = [];
  links.forEach((l, i) => {
    if (l.source === id) out.push({ id: l.target, relation: l.relation, direction: "out", linkIndex: i });
    else if (l.target === id) out.push({ id: l.source, relation: l.relation, direction: "in", linkIndex: i });
  });
  return out;
}

export type LinkMark = "path" | "near" | "sel" | "dim";

/**
 * Link highlighting. `path`: shortest control/network path (cyber relations only) between an asset with a recent security event and a machine that is
 * currently abnormal (alarm / anomaly / affected by an open incident / scenario target). `near`: cyber links directly touching a security-affected asset.
 * `sel`: links of the selected asset. This is topological reachability only - it is NOT evidence that one caused the other.
 */
export function markLinks(links: TwinLink[], secLevels: Record<string, number>, impacted: Set<string>, selected: string | null): Map<number, LinkMark> {
  const marks = new Map<number, LinkMark>();
  const affected = Object.entries(secLevels).filter(([, v]) => v >= 0.05).map(([k]) => k);
  if (affected.length) {
    const adj = new Map<string, { to: string; idx: number }[]>();
    links.forEach((l, i) => {
      if (!CYBER_RELATIONS.has(l.relation)) return;
      (adj.get(l.source) ?? adj.set(l.source, []).get(l.source)!).push({ to: l.target, idx: i });
      (adj.get(l.target) ?? adj.set(l.target, []).get(l.target)!).push({ to: l.source, idx: i });
    });
    for (const src of affected) {
      for (const e of adj.get(src) ?? []) if (!marks.has(e.idx)) marks.set(e.idx, "near");
      if (!impacted.size) continue;
      const prev = new Map<string, { from: string; idx: number }>();
      const seen = new Set<string>([src]);
      const queue = [src];
      while (queue.length) {
        const cur = queue.shift() as string;
        for (const e of adj.get(cur) ?? []) {
          if (seen.has(e.to)) continue;
          seen.add(e.to);
          prev.set(e.to, { from: cur, idx: e.idx });
          queue.push(e.to);
        }
      }
      for (const m of impacted) {
        if (m === src || !seen.has(m)) continue;
        let n = m;
        while (n !== src) {
          const p = prev.get(n) as { from: string; idx: number };
          marks.set(p.idx, "path");
          n = p.from;
        }
      }
    }
  }
  if (selected) {
    links.forEach((l, i) => {
      if (l.source === selected || l.target === selected) {
        if (!marks.has(i)) marks.set(i, "sel");
      } else if (!marks.has(i)) marks.set(i, "dim");
    });
  }
  return marks;
}

// ------------------------------------------------------------------------------------------------------------ whole-plant derivation
export interface IncidentAffect { id: string; title: string; status: string; severity: string; assets: string[] }

export interface TwinState {
  vis: Map<string, Vis>;
  marks: Map<number, LinkMark>;
  secLevels: Record<string, number>;
  impacted: Set<string>;
  scenarios: LiveScenario[];
  live: boolean;
}

export function deriveState(assets: TwinAsset[], links: TwinLink[], frame: TelemetryFrame | null, incidents: IncidentAffect[], selected: string | null): TwinState {
  const byId = new Map<string, FrameAsset>();
  frame?.assets.forEach((f) => byId.set(f.asset_id, f));
  const secLevels: Record<string, number> = {};
  const incAssets = new Set<string>();
  incidents.forEach((i) => i.assets.forEach((x) => incAssets.add(x)));
  const scenarioTargets = new Set<string>((frame?.scenarios ?? []).map((s) => s.asset_id).filter((x): x is string => !!x));
  const vis = new Map<string, Vis>();
  const impacted = new Set<string>();
  for (const a of assets) {
    const sec = frame ? frame.security?.[a.id] ?? 0 : a.security_level ?? 0;
    if (sec > 0) secLevels[a.id] = sec;
    const v = deriveVis(a, byId.get(a.id) ?? (frame ? undefined : liveFromSummary(a)), sec);
    v.incident = incAssets.has(a.id);
    if (isMachine(a) && (v.tone === "alarm" || (v.anomaly !== null && v.anomaly >= 0.4) || incAssets.has(a.id) || scenarioTargets.has(a.id))) {
      v.impacted = true;
      impacted.add(a.id);
    }
    vis.set(a.id, v);
  }
  return { vis, marks: markLinks(links, secLevels, impacted, selected), secLevels, impacted, scenarios: frame?.scenarios ?? [], live: !!frame };
}

// ------------------------------------------------------------------------------------------------------------ layout
export const PAD = 3.4; // half-size of a machine's floor tile (m)
export const ZONE_PALETTE = ["#3b82f6", "#06b6d4", "#6366f1", "#14b8a6", "#8b5cf6", "#0ea5e9"];
export function zoneColor(zone: string, zones: string[]): string {
  const i = zones.indexOf(zone);
  return ZONE_PALETTE[(i < 0 ? 0 : i) % ZONE_PALETTE.length];
}

export interface ZonePlan {
  zone: string;
  color: string;
  /** machine floor tiles (centre x,z) */
  pads: { id: string; x: number; z: number }[];
  /** label position on the floor (centre) and width */
  label: { x: number; z: number; w: number };
}
export interface PlatePlan { zone: string; y: number; minX: number; maxX: number; minZ: number; maxZ: number; color: string }

export const LAYER_COLOR: Record<string, string> = { "OT-Control": "#38bdf8", "OT-Network": "#2dd4bf", Cloud: "#c7d2fe" };

export function planLayout(assets: TwinAsset[]) {
  const machines = assets.filter(isMachine);
  const zoneNames = [...new Set(machines.map((m) => m.zone))].sort();
  const zones: ZonePlan[] = zoneNames.map((zone) => {
    const mem = machines.filter((m) => m.zone === zone);
    const left = Math.min(...mem.map((m) => m.pos[0]));
    // label sits under the left-most column of the zone (usually free floor)
    const col = mem.filter((m) => m.pos[0] === left).sort((p, q) => q.pos[1] - p.pos[1])[0];
    const w = Math.max(6, zone.length * 0.62 + 1.6);
    return { zone, color: zoneColor(zone, zoneNames), pads: mem.map((m) => ({ id: m.id, x: m.pos[0], z: m.pos[1] })), label: { x: left - PAD + w / 2, z: col.pos[1] + PAD + 0.9, w } };
  });
  const others = assets.filter((a) => !isMachine(a));
  const plates: PlatePlan[] = [...new Set(others.map((a) => a.zone))].map((zone) => {
    const mem = others.filter((a) => a.zone === zone);
    const pad = 2.6;
    return {
      zone, y: layerY(mem[0]) - 0.35, color: LAYER_COLOR[zone] ?? "#94a3b8",
      minX: Math.min(...mem.map((m) => m.pos[0])) - pad, maxX: Math.max(...mem.map((m) => m.pos[0])) + pad,
      minZ: Math.min(...mem.map((m) => m.pos[1])) - 1.9, maxZ: Math.max(...mem.map((m) => m.pos[1])) + 1.9,
    };
  });
  return { zones, plates, zoneNames };
}

// ------------------------------------------------------------------------------------------------------------ camera presets
export interface CamPreset { key: string; label: string; pos: [number, number, number]; target: [number, number, number] }
export const PRESETS: CamPreset[] = [
  { key: "overview", label: "Overview", pos: [19, 38, 40], target: [2, 1, -8] },
  { key: "machining", label: "Machining", pos: [-33, 14, 21], target: [-14, 1, -1.5] },
  { key: "assembly", label: "Assembly", pos: [2, 18, 30], target: [1, 1, -3] },
  { key: "utilities", label: "Utilities", pos: [34, 16, 24], target: [9, 1, 2] },
  { key: "network", label: "Network / IT", pos: [13, 22, 18], target: [6, 4.5, -21] },
  { key: "top", label: "Top-down", pos: [2, 74, -7], target: [2, 0, -8] },
];
export const presetOf = (k: string) => PRESETS.find((p) => p.key === k) ?? PRESETS[0];

export interface Layers { operations: boolean; network: boolean; labels: boolean; security: boolean; heat: boolean }
export const DEFAULT_LAYERS: Layers = { operations: true, network: true, labels: true, security: true, heat: false };

export const fmtVal = (v: number | null | undefined, d = 1) => (v === null || v === undefined || Number.isNaN(v) ? "–" : v.toFixed(d));
