import type { Run } from "./types";

/**
 * The backend keeps correlating for about two minutes after a scenario's scheduled end (engine `_corr_until`), so an
 * incident can still appear after the run is marked completed. Until then a missing incident is "pending", not a mismatch.
 */
export const SETTLE_S = 120;

export type VerdictState = "match" | "partial" | "mismatch" | "pending" | "not_evaluated";
export interface VerdictResult {
  state: VerdictState;
  observed: string[]; // verdicts of incidents produced, highest-risk first
  primary: string | null;
  note: string;
}

/** Compare what the platform concluded (verdict of the highest-risk incident) with what a correct system should conclude. */
export function compareVerdict(run: Run, nowS: number): VerdictResult {
  const incs = [...run.incidents].sort((a, b) => b.risk_score - a.risk_score);
  const observed = incs.map((i) => i.verdict);
  const primary = observed[0] ?? null;
  const expected = run.expected_verdict;
  if (!expected) return { state: "not_evaluated", observed, primary, note: "This scenario has no expected verdict." };
  if (run.status === "running") {
    return { state: "pending", observed, primary, note: "The scenario is still running; the platform keeps correlating evidence while it does." };
  }
  if (!incs.length) {
    const sinceEnd = run.ended_at ? nowS - run.ended_at : Infinity;
    if (sinceEnd < SETTLE_S && run.status === "completed") {
      return { state: "pending", observed, primary, note: "The run has ended but correlation continues for about two more minutes; an incident may still be opened." };
    }
    if (run.status === "stopped") return { state: "not_evaluated", observed, primary, note: "The run was stopped early, so no verdict is expected." };
    if (expected === "inconclusive") {
      return { state: "match", observed, primary, note: "No incident was opened. For a scenario made of weak, unrelated signals that is consistent with the expected 'inconclusive' outcome." };
    }
    return { state: "mismatch", observed, primary, note: "No incident was produced, so the platform did not reach the expected verdict for this run." };
  }
  if (expected === "inconclusive") {
    const ok = observed.every((v) => v === "inconclusive");
    return { state: ok ? "match" : "mismatch", observed, primary, note: ok ? "Every incident carries an 'inconclusive' verdict, as expected." : "The platform reached a firm verdict although the evidence was meant to be weak and unrelated." };
  }
  if (primary === expected) {
    return { state: "match", observed, primary, note: "The highest-risk incident of this run carries the expected verdict." };
  }
  if (observed.includes(expected)) {
    return {
      state: "partial",
      observed,
      primary,
      note: "One incident carries the expected verdict, but the highest-risk incident of this run carries a different one. This typically happens when runs overlap and their evidence is combined.",
    };
  }
  return { state: "mismatch", observed, primary, note: "None of the incidents produced during this run carries the expected verdict." };
}

/** Other runs whose active interval intersects this run's (their evidence can end up in the same incidents). */
export function overlappingRuns(run: Run, all: Run[], nowS: number): Run[] {
  const end = (r: Run) => r.ended_at ?? nowS;
  return all.filter((o) => o.id !== run.id && o.started_at < end(run) && end(o) > run.started_at);
}
