// Payload types for /api/security/* (see backend/src/aegistwin/api/security.py).
export interface Technique {
  id: string;
  name: string;
  tactic: string;
  matrix: "enterprise" | "ics" | string;
}

export interface SecEvent {
  id: string;
  ts: number;
  asset_id: string;
  source: string; // auth | config | ot | network | cloud
  event_type: string;
  severity: string;
  title: string;
  confidence: number;
  classification: string | null;
  detector: string;
  mitre: Technique[];
  origin: string; // "simulated" | "dataset_replay:kddcup99"
  scenario_id: string | null;
  /** not present on WebSocket messages */
  incident_id?: string | null;
  acknowledged?: boolean;
}

export interface SecEventDetail extends SecEvent {
  attrs: Record<string, unknown>;
}

export interface SecEventsResp {
  total: number;
  events: SecEvent[];
}

export interface SecSummary {
  window_minutes: number;
  bucket_s: number;
  total: number;
  by_severity: Record<string, number>;
  by_source: Record<string, number>;
  top_techniques: (Technique & { count: number })[];
  timeline: ({ t: number } & Record<string, number>)[];
  auth_timeline: { t: number; success: number; failure: number; flagged: number }[];
  asset_risk: { asset_id: string; level: number }[];
  simulated: boolean;
  open_alerts: number;
}

export interface RuleDef {
  id: string;
  title: string;
  severity: string;
  description: string;
  techniques: Technique[];
  /** only rendered when the API provides it */
  false_positive_notes?: string;
}

export interface MitreTech extends Technique {
  observed_24h: number;
  rule_coverage: boolean;
}

export interface AssetLite {
  id: string;
  name: string;
  kind: string;
}
