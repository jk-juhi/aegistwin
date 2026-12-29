"use client";
import { AlertTriangle } from "lucide-react";
import { useMemo } from "react";
import { Empty, ErrorBox, Spinner } from "@/components/ui";
import { fmtTime, verdictLabel } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import type { HistoryRow, LatestAssessment } from "./types";
import { VerdictBadge } from "./parts";

/** Re-scoring history of one incident (consecutive identical results collapsed). A stronger reading replaces the stored report; a weaker one is stored beside it as `latest_assessment`. */
export function useVerdictHistory(incidentId: string, enabled = true) {
  const res = useFetch<{ results: HistoryRow[] }>(enabled ? "/intelligence/history" : null, { limit: 100 }, { intervalMs: 20000 });
  const rows = useMemo(() => {
    const mine = (res.data?.results ?? []).filter((r) => r.incident_id === incidentId).sort((a, b) => a.created_at - b.created_at);
    // consecutive runs with the same verdict on the same primary asset are folded into one row (first-seen time, latest scores)
    const out: (HistoryRow & { count: number })[] = [];
    for (const r of mine) {
      const l = out[out.length - 1];
      if (l && l.verdict === r.verdict && l.primary_asset_id === r.primary_asset_id) Object.assign(l, { operational_score: r.operational_score, security_score: r.security_score, combined_risk: r.combined_risk, count: l.count + 1 });
      else out.push({ ...r, count: 1 });
    }
    return out;
  }, [res.data, incidentId]);
  return { ...res, rows };
}

export function VerdictChangeNotice({ rows, currentVerdict, latest }: { rows: HistoryRow[]; currentVerdict: string; latest?: LatestAssessment }) {
  if (latest) {
    // The backend keeps the stronger assessment while the incident is open and stores the newer, weaker reading next to it.
    return (
      <div role="note" className="flex items-start gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">
        <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
        <p><b>This incident keeps its earlier assessment.</b> The latest correlation window rates it “{verdictLabel[latest.verdict] ?? latest.verdict}” (operational {latest.scores.operational.toFixed(2)}, security {latest.scores.security.toFixed(2)}, risk {latest.risk_score.toFixed(0)}) because older evidence has aged out of the sliding window. That does not show the situation has ended: the verdict, scores and evidence below are the ones that earned the incident its rating, and only an analyst downgrades or closes it.</p>
      </div>
    );
  }
  const earlier = rows.find((r) => r.verdict !== currentVerdict);
  if (!earlier) return null;
  return (
    <div role="note" className="flex items-start gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">
      <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
      <p><b>The verdict of this incident has changed over time.</b> Earlier correlation runs rated it “{verdictLabel[earlier.verdict] ?? earlier.verdict}” (operational {earlier.operational_score.toFixed(2)}, security {earlier.security_score.toFixed(2)}, risk {earlier.combined_risk.toFixed(0)}); the current report says “{verdictLabel[currentVerdict] ?? currentVerdict}”. A stronger verdict replaces a weaker one as evidence arrives; see the re-scoring history below.</p>
    </div>
  );
}

export function VerdictHistoryCard({ state }: { state: ReturnType<typeof useVerdictHistory> }) {
  if (state.error && !state.data) return <ErrorBox error={state.error} retry={state.reload} />;
  if (state.loading && !state.data) return <Spinner />;
  if (!state.rows.length) return <Empty>No stored correlation results for this incident among the latest 100 runs.</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <caption className="sr-only">Re-scoring history</caption>
        <thead><tr className="border-b border-ink-700 text-[11px] uppercase tracking-wider text-slate-400"><th className="px-2 py-1.5 font-medium">First seen</th><th className="px-2 py-1.5 font-medium">Primary</th><th className="px-2 py-1.5 font-medium">Verdict</th><th className="px-2 py-1.5 text-right font-medium" title="latest run in the group">Op.</th><th className="px-2 py-1.5 text-right font-medium">Sec.</th><th className="px-2 py-1.5 text-right font-medium">Risk</th><th className="px-2 py-1.5 text-right font-medium">Runs</th></tr></thead>
        <tbody className="divide-y divide-ink-700/50">
          {state.rows.slice(-12).map((r) => (
            <tr key={r.id}>
              <td className="whitespace-nowrap px-2 py-1.5 font-mono">{fmtTime(r.created_at)}</td>
              <td className="px-2 py-1.5 font-mono">{r.primary_asset_id}</td>
              <td className="px-2 py-1.5"><VerdictBadge verdict={r.verdict} /></td>
              <td className="px-2 py-1.5 text-right font-mono tabular-nums">{r.operational_score.toFixed(2)}</td>
              <td className="px-2 py-1.5 text-right font-mono tabular-nums">{r.security_score.toFixed(2)}</td>
              <td className="px-2 py-1.5 text-right font-mono tabular-nums" >{r.combined_risk.toFixed(0)}</td>
              <td className="px-2 py-1.5 text-right font-mono tabular-nums text-slate-400">×{r.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
