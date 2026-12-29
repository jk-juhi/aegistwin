// Payload shapes of /api/intelligence/* and /api/incidents/* (see backend/src/aegistwin/api/{intelligence,incidents}.py,
// correlation/engine.py and services/incidents.py). Optional fields are optional on purpose: engineers receive a trimmed report.
export type Domain = "operational" | "security";

export interface GraphNode {
  id: string;
  label: string;
  kind: string; // sensor_anomaly | failure_risk | auth | config | ot | network | cloud
  domain: Domain;
  asset_id: string;
  ts: number;
  severity: number; // 0..1
  confidence: number; // 0..1
}
export interface GraphEdge {
  source: string;
  target: string;
  weight: number;
  temporal: number;
  topology: number;
  type_prior: number;
  dt_seconds: number;
}
export interface GraphPayload {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface Mitre {
  id: string;
  name: string;
  matrix?: string;
  tactic?: string;
}
export interface ContributingFeature {
  feature: string;
  share: number;
  value: number;
  robust_z: number;
  direction: string;
}
export type EvidenceDetails = {
  mitre?: Mitre[];
  scenario_id?: string | null;
  sim_scenario_id?: string | null;
  detector?: string;
  event_count?: number;
  event_ids?: string[];
  first_ts?: number;
  last_ts?: number;
  severity?: string;
  classification?: string;
  model?: string;
  model_version?: string;
  pattern_hint?: string | null;
  duration_s?: number;
  peak_risk?: number;
  contributing_features?: ContributingFeature[];
  [k: string]: unknown;
};
export interface EvidenceItem extends GraphNode {
  details: EvidenceDetails;
}

export interface Contribution {
  id: string;
  label: string;
  asset: string;
  impact: number;
  severity: number;
  confidence: number;
}
export interface CrossEdge {
  a: string;
  b: string;
  weight: number;
  temporal: number;
  topology: number;
  type_prior: number;
  confidence: number;
  dt_seconds: number;
  path: string[];
}
export interface Breakdown {
  formula: string;
  operational: { score: number; raw_noisy_or: number; history_discount: number; prior_episodes_on_asset: number; contributions: Contribution[] };
  security: { score: number; contributions: Contribution[] };
  link: { strength: number; top_cross_domain_edges: CrossEdge[] };
  criticality: { asset: string; level: number; multiplier: number };
  synergy: number;
  base: number;
}

export interface Hypothesis {
  statement: string;
  plausibility: "high" | "medium" | "low" | string;
  supporting_evidence: string[];
  evidence_against: string[];
}
export interface TimelineRow {
  t_plus_s: number;
  ts: number;
  asset: string;
  kind: string;
  label: string;
  severity: number;
}
export interface TelemetryContext {
  asset_id?: string;
  baseline_samples?: number;
  baseline_window_s?: number;
  evidence_window_samples?: number;
  sensors?: Record<string, { before_mean: number | null; during_mean: number | null; change_pct: number | null }>;
}
export interface Scores {
  operational: number;
  security: number;
  link_strength: number;
}

/** One cluster of /api/intelligence/live */
export interface LiveCluster {
  primary_asset: string;
  verdict: string;
  verdict_rule: string;
  verdict_strength: number;
  risk_score: number;
  severity: string;
  scores: Scores;
  breakdown: Breakdown;
  graph: GraphPayload;
  title: string;
  summary: string;
  hypotheses: Hypothesis[];
  recommended_actions: string[];
  caveats: string[];
  timeline: TimelineRow[];
}
export interface LiveResponse {
  window_s: number;
  evidence_nodes: number;
  clusters: LiveCluster[];
  ts: number;
}
export interface HistoryRow {
  id: string;
  created_at: number;
  primary_asset_id: string;
  verdict: string;
  operational_score: number;
  security_score: number;
  combined_risk: number;
  incident_id: string | null;
}
export interface Methodology {
  edge_weight: string;
  temporal: string;
  topology: string;
  edge_threshold: number;
  operational_score: string;
  security_score: string;
  risk: string;
  verdict_rules: string[];
  type_priors: Record<string, number>;
  limits: string;
}

export interface IncidentSummary {
  id: string;
  title: string;
  status: string;
  severity: string;
  verdict: string;
  risk_score: number;
  primary_asset_id: string;
  summary: string;
  scenario_id: string | null;
  created_at: string;
  updated_at: string;
  simulated: boolean;
  n_evidence: number;
}
/** Newer, weaker reading stored next to the retained assessment (see docs/CORRELATION.md, "verdicts do not downgrade"). */
export interface LatestAssessment {
  ts: number;
  verdict: string;
  risk_score: number;
  severity: string;
  scores: Scores;
  summary: string;
  note: string;
}
export interface IncidentReport {
  latest_assessment?: LatestAssessment;
  schema?: string;
  environment?: string;
  verdict: string;
  verdict_rule: string;
  verdict_strength: number;
  verdict_strength_note?: string;
  risk_score: number;
  severity: string;
  primary_asset: string;
  affected_assets?: string[];
  scores: Scores;
  score_breakdown: Breakdown;
  evidence: EvidenceItem[];
  node_ids: string[];
  graph: GraphPayload;
  summary: string;
  timeline: TimelineRow[];
  hypotheses: Hypothesis[];
  recommended_actions: string[];
  caveats: string[];
  telemetry_context?: TelemetryContext;
}
export interface IncidentAction {
  id: string;
  ts: string;
  user: string;
  action: string;
  detail: string;
  simulated: boolean;
}
export interface IncidentDetail extends IncidentSummary {
  report: IncidentReport;
  actions: IncidentAction[];
  events: { id: string; ts: number; asset_id: string; severity: string; title: string; detector: string }[];
}
