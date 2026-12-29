"use client";
import { ShieldCheck, ShieldOff } from "lucide-react";
import { useMemo } from "react";
import { Badge, Empty } from "@/components/ui";
import { cn } from "@/lib/format";
import { TechniqueChip } from "./shared";
import type { MitreTech, RuleDef } from "./types";

/** Display order of tactic columns (kill-chain-like); unknown tactics are appended alphabetically. */
const TACTIC_ORDER = ["Initial Access / Persistence", "Persistence", "Credential Access", "Discovery", "Lateral Movement", "Collection", "Impair Process Control", "Defense Evasion", "Exfiltration", "Impact"];

function group(techs: MitreTech[], matrix: string) {
  const m = new Map<string, MitreTech[]>();
  for (const t of techs.filter((x) => x.matrix === matrix)) m.set(t.tactic, [...(m.get(t.tactic) ?? []), t]);
  const rank = (k: string) => (TACTIC_ORDER.indexOf(k) === -1 ? 99 : TACTIC_ORDER.indexOf(k));
  return [...m.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]));
}

function Tile({ t, rules }: { t: MitreTech; rules: RuleDef[] }) {
  const ruleIds = rules.filter((r) => r.techniques.some((x) => x.id === t.id)).map((r) => r.id);
  const seen = t.observed_24h > 0;
  return (
    <li className={cn("rounded-lg border p-2.5 text-xs", seen ? "border-violet-400/50 bg-violet-500/10" : "border-ink-700 bg-ink-850/70")}>
      <div className="flex items-start justify-between gap-2">
        <TechniqueChip t={t} />
        {seen ? <Badge tone="sec">seen {t.observed_24h}×</Badge> : <span className="text-[11px] text-slate-500">not seen in 24 h</span>}
      </div>
      <div className="mt-1.5 text-[13px] font-medium text-slate-100">{t.name}</div>
      <div className={cn("mt-1.5 flex items-start gap-1.5", t.rule_coverage ? "text-emerald-300" : "text-slate-400")}>
        {t.rule_coverage ? <ShieldCheck size={13} className="mt-px shrink-0" aria-hidden="true" /> : <ShieldOff size={13} className="mt-px shrink-0" aria-hidden="true" />}
        <span>{t.rule_coverage ? <>Rule coverage: <span className="font-mono">{ruleIds.join(", ") || "yes"}</span></> : "No detection rule targets this technique"}</span>
      </div>
    </li>
  );
}

function Matrix({ title, techs, rules }: { title: string; techs: MitreTech[]; rules: RuleDef[] }) {
  const cols = group(techs, title === "ATT&CK for ICS" ? "ics" : "enterprise");
  if (!cols.length) return null;
  return (
    <section aria-label={title}>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">{title}</h3>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cols.map(([tactic, ts]) => (
          <div key={tactic} className="min-w-0">
            <div className="mb-1.5 rounded-md bg-ink-800 px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-300">{tactic}</div>
            <ul className="space-y-2">
              {ts.map((t) => (
                <Tile key={t.id} t={t} rules={rules} />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

export function MitreView({ techniques, rules }: { techniques: MitreTech[]; rules: RuleDef[] }) {
  const stats = useMemo(() => {
    const covered = techniques.filter((t) => t.rule_coverage).length;
    const seen = techniques.filter((t) => t.observed_24h > 0).length;
    return { covered, seen, total: techniques.length };
  }, [techniques]);
  if (!techniques.length) return <Empty>The API returned no ATT&amp;CK techniques.</Empty>;
  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-ink-700 bg-ink-850/70 p-3 text-xs leading-relaxed text-slate-300">
        <p>
          <b className="text-slate-100">How to read this.</b> <b className="text-emerald-300">Rule coverage</b> shows which techniques our detection rules are <i>written for</i> – it is a statement about the rules, not about what was attacked.{" "}
          <b className="text-violet-300">Seen</b> counts non-info events in the last 24 h that carry a technique label; every event here is simulated or a KDD99 replay, so a count means &quot;the detector produced this label&quot;, not that an adversary used the technique.
        </p>
        <p className="mt-1.5 text-slate-400">
          The matrix is the {stats.total}-technique subset used by this product, not the full ATT&amp;CK framework. Labels from the network ML classifier use a coarse mapping from KDD99 categories (dos, probe, r2l, u2r) to techniques, so they are approximations.
        </p>
        <p className="mt-2 flex flex-wrap gap-2">
          <Badge tone="ok">{stats.covered} of {stats.total} covered by a rule</Badge>
          <Badge tone="sec">{stats.seen} labelled in the last 24 h</Badge>
        </p>
      </div>
      <Matrix title="ATT&CK Enterprise" techs={techniques} rules={rules} />
      <Matrix title="ATT&CK for ICS" techs={techniques} rules={rules} />
    </div>
  );
}
