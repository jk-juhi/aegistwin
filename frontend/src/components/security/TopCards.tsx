"use client";
import { Card, Empty } from "@/components/ui";
import { MiniBar, SOURCE_LABEL, TechniqueChip } from "./shared";
import type { RuleDef, SecEvent, SecSummary } from "./types";

function Row({ left, right, value, max, color }: { left: React.ReactNode; right: React.ReactNode; value: number; max: number; color?: string }) {
  return (
    <li className="py-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="min-w-0 truncate text-slate-200">{left}</span>
        <span className="shrink-0 tabular-nums text-slate-400">{right}</span>
      </div>
      <MiniBar value={value} max={max} color={color} label={`${value}`} />
    </li>
  );
}

/** Three compact "top N" cards: rules that fired, ATT&CK labels, event sources. */
export function TopCards({ summary, alerts, rules, windowLabel }: { summary: SecSummary; alerts: SecEvent[] | null; rules: RuleDef[]; windowLabel: string }) {
  const byRule = new Map<string, number>();
  for (const e of alerts ?? []) if (e.classification) byRule.set(e.classification, (byRule.get(e.classification) ?? 0) + 1);
  const topRules = [...byRule.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const srcs = Object.entries(summary.by_source).sort((a, b) => b[1] - a[1]);
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="min-w-0" title="Top alert rules" subtitle={`Rule alerts in the last ${windowLabel}`}>
        {alerts === null ? null : topRules.length ? (
          <ul className="divide-y divide-ink-700/40">
            {topRules.map(([id, n]) => (
              <Row key={id} left={<><span className="font-mono text-violet-200">{id}</span> <span className="text-slate-400">{rules.find((r) => r.id === id)?.title}</span></>} right={n} value={n} max={topRules[0][1]} />
            ))}
          </ul>
        ) : (
          <Empty>No rule alerts in this window.</Empty>
        )}
      </Card>
      <Card className="min-w-0" title="Top ATT&CK labels" subtitle="Technique labels on events in this window (consistent with, not proof of)">
        {summary.top_techniques.length ? (
          <ul className="divide-y divide-ink-700/40">
            {summary.top_techniques.slice(0, 6).map((t) => (
              <Row key={t.id} left={<span className="inline-flex items-center gap-1.5"><TechniqueChip t={t} /> {t.name}</span>} right={t.count} value={t.count} max={summary.top_techniques[0].count} />
            ))}
          </ul>
        ) : (
          <Empty>No technique labels in this window.</Empty>
        )}
      </Card>
      <Card className="min-w-0" title="Events by source" subtitle={`All severities, last ${windowLabel}`}>
        {srcs.length ? (
          <ul className="divide-y divide-ink-700/40">
            {srcs.map(([s, n]) => (
              <Row key={s} left={SOURCE_LABEL[s] ?? s} right={n} value={n} max={srcs[0][1]} color="#38bdf8" />
            ))}
          </ul>
        ) : (
          <Empty>No events in this window.</Empty>
        )}
      </Card>
    </div>
  );
}
