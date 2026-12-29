"use client";
import { Badge, SeverityBadge } from "@/components/ui";
import { COLORS } from "@/components/charts";
import { ScoreMeter, ScoreMeters, VerdictBadge } from "./parts";
import type { Scores } from "./types";
import { RULE_READING, ruleCode, ruleText } from "./util";

export const STRENGTH_NOTE = "heuristic evidence strength, not a calibrated probability";

/** Shown when an inconclusive verdict still carries a high/critical severity (the engine scores each domain on its own in that case). */
export function InconclusiveSeverityNote({ verdict, severity, rule }: { verdict: string; severity: string; rule: string }) {
  if (verdict !== "inconclusive" || !(severity === "high" || severity === "critical")) return null;
  return (
    <p className="rounded-lg border border-slate-500/30 bg-slate-500/10 p-2 text-[11px] leading-relaxed text-slate-300">
      <b>Inconclusive, yet {severity}:</b> the severity follows the stronger evidence domain on its own (no compounding between domains{rule.startsWith("R4") ? ", because the link between them is weak" : ""}). It says the individual signals are strong, not that a security incident was identified.
    </p>
  );
}

/** Why did the engine pick this verdict? Rule applied, plain-language reading, evidence strength, the three scores. */
export function VerdictExplanation({ verdict, rule, strength, strengthNote, scores, risk, severity }: {
  verdict: string; rule: string; strength: number; strengthNote?: string; scores: Scores; risk: number; severity: string;
}) {
  const code = ruleCode(rule);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <VerdictBadge verdict={verdict} />
        {code && <Badge tone="brand">Rule {code}</Badge>}
        <SeverityBadge severity={severity} />
        <span className="text-xs text-slate-400">combined risk <b className="font-mono text-slate-100">{risk.toFixed(0)}/100</b></span>
      </div>
      <div className="rounded-lg border border-ink-700 bg-ink-900/60 p-3 text-sm">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Rule applied</div>
        <p className="mt-1 text-slate-200">{code ? <span className="font-mono text-sky-300">{code}: </span> : null}{ruleText(rule) || "–"}</p>
        {code && RULE_READING[code] && (
          <>
            <div className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">In plain language</div>
            <p className="mt-1 text-slate-300">{RULE_READING[code]}</p>
          </>
        )}
      </div>
      <InconclusiveSeverityNote verdict={verdict} severity={severity} rule={rule} />
      <ScoreMeters operational={scores.operational} security={scores.security} link={scores.link_strength} />
      <div>
        <ScoreMeter label="Verdict strength" value={strength} color={COLORS.brand} hint={<span>{strengthNote ?? STRENGTH_NOTE}. It says how strongly the evidence satisfies this rule, not how likely the verdict is to be true.</span>} />
      </div>
    </div>
  );
}
