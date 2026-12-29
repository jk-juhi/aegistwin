// Payload types for /api/simulation/* (see backend/src/aegistwin/api/sim.py).
export interface Scenario {
  key: string;
  name: string;
  category: "operational" | "security" | "cross_domain" | "inconclusive" | string;
  summary: string;
  needs_machine: boolean;
  duration_s: number;
  expected_verdict: string;
  allowed: boolean;
}
export interface ScenariosResp {
  scenarios: Scenario[];
  machines: { id: string; name: string }[];
  safety: string;
}
export interface RunIncident {
  id: string;
  title: string;
  verdict: string;
  severity: string;
  risk_score: number;
}
export interface Run {
  id: string;
  scenario: string;
  name: string;
  category: string | null;
  asset_id: string | null;
  status: "running" | "completed" | "stopped" | string;
  started_at: number;
  ended_at: number | null;
  duration_s: number | null;
  expected_verdict: string | null;
  elapsed_s: number | null;
  incidents: RunIncident[];
}
export interface LaunchResp {
  id: string;
  scenario: string;
  asset_id: string | null;
  duration_s: number;
  started: number;
  expected_verdict: string;
}
