import type { AssetSummary } from "@/lib/types";

export interface AssetLinkRow { source: string; target: string; relation: string }
export interface AnomalyFeature { feature: string; value: number; robust_z: number; share: number; direction: "high" | "low" }
export interface AnomalyExplanation { contributing_features: AnomalyFeature[]; pattern_hint: string | null; pattern_similarity: number }
export interface RiskContributor { feature: string; value: number; effect: number; direction: string }
export interface MaintRecord {
  id: number;
  asset_id: string;
  kind: string;
  status: string;
  scheduled_for: string | null;
  completed_at: string | null;
  notes: string;
  source: string;
  created_at: string;
}
export interface RelatedIncident { id: string; title: string; severity: string; verdict: string; status: string; created_at: string }
export interface AssetDetail extends AssetSummary {
  links: AssetLinkRow[];
  top_risk_contributors: RiskContributor[];
  anomaly_explanation: AnomalyExplanation | null;
  maintenance: MaintRecord[];
  incidents: RelatedIncident[];
}

/** Human-readable names for the anomaly model's features (all are ratios to the asset's RATED values, except humidity). */
export const ANOMALY_FEATURE: Record<string, { label: string; fmt: (v: number) => string }> = {
  temp_rise_ratio: { label: "Temperature rise above ambient", fmt: (v) => `${(v * 100).toFixed(0)} % of rated rise` },
  humidity_pct: { label: "Humidity", fmt: (v) => `${v.toFixed(1)} %` },
  vibration_ratio: { label: "Vibration", fmt: (v) => `${(v * 100).toFixed(0)} % of rated` },
  pressure_ratio: { label: "Pressure", fmt: (v) => `${(v * 100).toFixed(0)} % of rated` },
  rpm_ratio: { label: "Speed (rpm)", fmt: (v) => `${(v * 100).toFixed(0)} % of rated` },
  torque_ratio: { label: "Torque", fmt: (v) => `${(v * 100).toFixed(0)} % of rated` },
  energy_ratio: { label: "Power draw", fmt: (v) => `${(v * 100).toFixed(0)} % of rated` },
  energy_per_rpm_ratio: { label: "Power per rpm", fmt: (v) => `${(v * 100).toFixed(0)} % of rated` },
};

/** Failure-risk model (AI4I schema) feature names. */
export const RISK_FEATURE: Record<string, string> = {
  air_temp_k: "Air temperature (K)",
  process_temp_k: "Process temperature (K)",
  rpm: "Speed (rpm)",
  torque_nm: "Torque (N·m)",
  tool_wear_min: "Tool wear (min)",
  temp_diff_k: "Process − air temperature (K)",
  power_w: "Mechanical power (W)",
  wear_torque: "Tool wear × torque (strain proxy)",
  type_L: "Product quality variant L",
  type_M: "Product quality variant M",
  type_H: "Product quality variant H",
};

/** Keep at most `max` rows; each kept row is the maximum of its bucket so score peaks are not smoothed away. */
export function thinMax<T extends Record<string, number | null | string>>(rows: T[], key: string, max = 400): T[] {
  if (rows.length <= max) return rows;
  const n = Math.ceil(rows.length / max);
  const out: T[] = [];
  for (let i = 0; i < rows.length; i += n) {
    const chunk = rows.slice(i, i + n);
    out.push(chunk.reduce((b, r) => (((r[key] as number) ?? -Infinity) > ((b[key] as number) ?? -Infinity) ? r : b)));
  }
  return out;
}

export const RANGES = [5, 15, 60] as const;
export type Range = (typeof RANGES)[number];
