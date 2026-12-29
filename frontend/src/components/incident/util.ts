import { COLORS } from "@/components/charts";
import type { Domain, EvidenceDetails, GraphEdge, GraphNode } from "./types";

export const DOMAIN_COLOR: Record<Domain, string> = { operational: COLORS.ops, security: COLORS.sec };
export const DOMAIN_LABEL: Record<Domain, string> = { operational: "Operational (machine health)", security: "Security (cyber)" };

export const KIND_LABEL: Record<string, string> = {
  sensor_anomaly: "Sensor anomaly",
  failure_risk: "Failure-risk prediction",
  auth: "Authentication event",
  config: "Configuration change",
  ot: "OT / control-network event",
  network: "Network event",
  cloud: "Cloud event",
};
export const kindLabel = (k: string) => KIND_LABEL[k] ?? k.replace(/_/g, " ");

/** Evidence intensity used for node size: severity × confidence (same quantity the noisy-OR uses). */
export const impactOf = (n: Pick<GraphNode, "severity" | "confidence">) => Math.max(0, Math.min(1, n.severity * n.confidence));

export const ruleCode = (rule: string | undefined | null): string | null => /^R\d/.exec(rule ?? "")?.[0] ?? null;
export const ruleText = (rule: string | undefined | null): string => (rule ?? "").replace(/^R\d:\s*/, "");

/** Plain-language reading of each verdict rule (static explanation of backend/correlation/engine.py `decide`). */
export const RULE_READING: Record<string, string> = {
  R1: "Machine-health evidence and cyber evidence are both substantial and sit close together in time and in the plant topology. The evidence is consistent with a possible security incident, but timing and topology alone cannot show that one caused the other.",
  R2: "There is substantial security evidence, but the machines behave normally (no operational impact observed). Treated as a possible security incident without an observed effect on the process.",
  R3: "There is substantial machine-health evidence and no significant security evidence. This is most consistent with an operational / mechanical issue.",
  R4: "Both domains show evidence, but the temporal / topological link between them is weak. These may be two independent problems, so no security conclusion is drawn.",
  R5: "The evidence is weak or mixed: neither domain reaches its threshold. No firm conclusion; the risk score is capped below “high”.",
};

export const VERDICT_TONE: Record<string, "ops" | "sec" | "slate"> = { operational_issue: "ops", possible_security_incident: "sec", inconclusive: "slate" };

export const STATUS_TONE: Record<string, "ok" | "warn" | "bad" | "brand" | "slate"> = { open: "bad", investigating: "warn", contained: "brand", resolved: "ok", false_positive: "slate" };
export const statusLabel = (s: string) => s.replace(/_/g, " ");

export const fmt2 = (v: number | null | undefined) => (v === null || v === undefined || Number.isNaN(v) ? "–" : v.toFixed(2));
export const fmt3 = (v: number | null | undefined) => (v === null || v === undefined || Number.isNaN(v) ? "–" : v.toFixed(3));

/** First scenario id found on an evidence item (real or simulated scenario tag). */
export const scenarioOf = (d: EvidenceDetails | undefined) => (d?.scenario_id as string | null | undefined) || (d?.sim_scenario_id as string | null | undefined) || null;

export interface EdgeFactors {
  weight: number;
  temporal: number;
  topology: number;
  prior: number;
  /** sqrt(conf_i × conf_j) recomputed from the node confidences */
  confidence: number;
  /** 1.1 when a security signal precedes an operational deviation, else 1 (inferred from node domains/times; the API does not send it per edge) */
  bonus: number;
  dt: number;
}
export function edgeFactors(e: GraphEdge, a: GraphNode | undefined, b: GraphNode | undefined): EdgeFactors {
  const confidence = a && b ? Math.sqrt(Math.max(0, a.confidence) * Math.max(0, b.confidence)) : NaN;
  let bonus = 1;
  if (a && b && a.domain !== b.domain) {
    const [first, second] = a.ts <= b.ts ? [a, b] : [b, a];
    if (first.domain === "security" && second.domain === "operational") bonus = 1.1;
  }
  return { weight: e.weight, temporal: e.temporal, topology: e.topology, prior: e.type_prior, confidence, bonus, dt: e.dt_seconds };
}

export function nodeMap(nodes: GraphNode[]): Map<string, GraphNode> {
  return new Map(nodes.map((n) => [n.id, n]));
}

export const clock = (ts: number) => new Date(ts * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** Human-friendly relative time offset, e.g. "+8s", "-1m 05s". */
export function relSeconds(s: number): string {
  const sign = s < 0 ? "-" : "+";
  const a = Math.abs(Math.round(s));
  return a < 90 ? `${sign}${a}s` : `${sign}${Math.floor(a / 60)}m ${String(a % 60).padStart(2, "0")}s`;
}
