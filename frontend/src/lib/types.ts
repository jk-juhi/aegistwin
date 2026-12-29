// Core shared types. Page-specific payload types live next to the pages that use them.
export type Role = "admin" | "engineer" | "analyst" | "viewer";

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  is_demo: boolean;
  permissions: string[];
}

export interface Reading {
  ts: number;
  asset_id: string;
  status: "running" | "idle" | "stopped" | "fault" | string;
  maintenance_status: string;
  temperature_c: number;
  ambient_temp_c: number;
  humidity_pct: number;
  vibration_mms: number;
  pressure_bar: number;
  rpm: number;
  energy_kw: number;
  torque_nm: number;
  tool_wear_min: number;
  simulated: boolean;
  sim_fault_level: number;
  warming_up: boolean;
}

export interface AssetSummary {
  id: string;
  name: string;
  kind: string; // machine | plc | switch | firewall | gateway | hmi | historian | cloud ...
  zone: string;
  pos: [number, number];
  profile: string;
  criticality: number;
  tags: string[];
  simulated: boolean;
  alarm: boolean;
  security_level: number;
  reading: Reading | null;
  anomaly_score: number | null;
  failure_risk: number | null;
  risk_band: "low" | "medium" | "high" | string | null;
  rated?: Record<string, number>;
  health?: { score: number; basis: string };
}

export type Severity = "info" | "low" | "medium" | "high" | "critical";
