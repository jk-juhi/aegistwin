// Payload types for the predictive-maintenance, cloud and analytics/models pages (shapes verified against backend/src/aegistwin/api/*.py).

export interface PdmContributor { feature: string; value: number; effect: number; direction: string }

export interface PdmRow {
  asset_id: string;
  name: string;
  zone: string;
  failure_risk: number | null;
  risk_band: string | null;
  anomaly_score: number | null;
  alarm: boolean;
  tool_wear_min: number | null;
  maintenance_status: string | null;
  status: string | null;
  contributors: PdmContributor[];
  maintenance_open: boolean;
  criticality: number;
  priority: number;
}

export interface PdmOverview {
  assets: PdmRow[];
  model: { name: string; version: string | null; family: string | null; kind: string | null; headline: Record<string, number> | null; threshold: number | null };
  disclosure: string;
}

export interface PdmInputs { type: "L" | "M" | "H"; air_temp_k: number; process_temp_k: number; rpm: number; torque_nm: number; tool_wear_min: number }

export interface PdmPrediction {
  failure_risk: number;
  band: string;
  above_operating_threshold: boolean;
  operating_threshold: number;
  contributors: PdmContributor[];
  model: string;
  latency_ms: number;
}

export interface RulEngine { unit: number; observed_cycles: number; true_rul_at_last_cycle: number }
export interface RulPoint { cycle: number; rul_pred: number; rul_low: number; rul_high: number; rul_true: number }
export interface RulResult {
  unit: number;
  cycle: number;
  last_observed_cycle: number;
  rul_pred: number;
  rul_low: number;
  rul_high: number;
  interval_coverage_nominal: number;
  rul_true_clipped: number;
  trajectory: RulPoint[];
  version: string;
  latency_ms: number;
  disclosure: string;
}

export interface MaintRecord {
  id: number;
  asset_id: string;
  kind: "preventive" | "corrective" | "inspection" | string;
  status: "scheduled" | "in_progress" | "completed" | "cancelled" | string;
  scheduled_for: string | null;
  completed_at: string | null;
  notes: string;
  source: "manual" | "model_recommendation" | "incident" | string;
  created_at: string;
  effect?: string | null;
}

export interface CloudPoint { t: number; cpu_pct: number | null; mem_pct: number | null; egress_mbps: number | null; ingest_msgs_s: number | null; api_error_rate: number | null }
export interface CloudMetrics { bucket_s: number; series: Record<string, CloudPoint[]>; simulated: boolean }

export interface SecEvent { id: string; ts: number; asset_id: string; source: string; event_type: string; severity: string; title: string; confidence: number; classification: string | null; detector: string; incident_id: string | null }

export type Headline = Record<string, number>;
export interface ModelVersion { version: string; active: boolean; kind: string; created_at: string; headline: Headline | null; artifact_sha256: string }
export interface ModelInfo {
  name: string;
  active_version: string | null;
  kind: string | null;
  family: string | null;
  task: string | null;
  headline: Headline | null;
  dataset: string | null;
  note: string | null;
  versions: ModelVersion[];
}
export interface ModelEvaluation { name: string; version: string; metrics: Record<string, unknown>; report_markdown: string; manifest: Record<string, unknown> }

export interface Transparency {
  models: { name: string; version: string; kind: string; family: string | null; task: string | null; dataset: string | null; headline: Headline | null; limitations: string | null; note: string | null }[];
  datasets: { name: string; use: string; licence: string; url: string | null; nature: string }[];
  disclosure: string;
}

export interface GateCheck { check: string; passed: boolean; detail: string }
export interface Gate { passed: boolean; checks: GateCheck[]; primary_metric: string }
export interface RetrainJob {
  id: number;
  model_name: string;
  status: "queued" | "running" | "failed" | "candidate_ready" | "gate_failed" | string;
  started_at: string | null;
  finished_at: string | null;
  candidate_version: string | null;
  gate: Gate | null;
  log_tail: string;
}

export interface DriftFeature { psi: number; status: string; live_mean: number; ref_mean: number }
export interface DriftReport { status: string; max_psi?: number; rows?: number; features?: Record<string, DriftFeature>; interpretation?: string; note?: string }
export interface LatencyStat { n_calls: number; p50_ms: number; p95_ms: number; mean_ms: number }
export interface Monitoring {
  inference_latency_inprocess: Record<string, LatencyStat>;
  per_model_db: Record<string, { predictions_1h: number; mean_latency_ms: number; p95_latency_ms: number }>;
  drift: Record<string, DriftReport>;
  live_anomaly_performance: { window_min: number; n: number; tp: number; fp: number; fn: number; tn: number; precision: number | null; recall: number | null; basis: string };
  failure_risk_band_counts_1h: Record<string, number>;
  loaded: Record<string, string>;
}

export interface Rolling { n: number | null; p50: number | null; p95: number | null; mean: number | null; max: number | null }
export interface AnalyticsOverview {
  since: string;
  process_uptime_s: number;
  uptime_note: string;
  engine: { leader: boolean; ticks: number; last_tick_ms: number | null; last_error: string | null; ws_clients: number; running_scenarios: string[]; uptime_s: number };
  tick_ms_10min: Rolling;
  api_latency_ms_10min: Rolling;
  api_routes: ({ route: string } & Rolling)[];
  event_processing_ms_10min: Rolling;
  event_throughput_per_s_60s: number;
  sensor_readings_per_s_60s: number;
  inference: Record<string, LatencyStat>;
  models: Record<string, { version: string; kind: string; headline: Headline | null }>;
  database: { ping_ms: number; size_mb: number; connections: number; oldest_sensor_reading: string | null; top_tables_live_rows: { table: string; rows: number }[] };
  websocket: { clients: number; messages_sent: number; slow_clients_dropped: number };
  usage?: {
    registered_users: number;
    active_sessions: number;
    logins_24h: number;
    demo_sessions_24h: number;
    anonymous_visitors_24h: number;
    top_pages_24h: { path: string; views: number }[];
    simulation_runs_total: number;
    incidents_total: number;
    security_events_24h: number;
  };
}

export interface IncidentSummary { id: string; title: string; status: string; severity: string; verdict: string; risk_score: number; primary_asset_id: string | null; created_at: string; simulated: boolean }
export interface SecuritySummary { window_minutes: number; total: number; by_severity: Record<string, number>; by_source: Record<string, number> }
