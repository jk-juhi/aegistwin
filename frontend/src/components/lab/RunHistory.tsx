"use client";
import Link from "next/link";
import { Card, Empty, ErrorBox, Spinner } from "@/components/ui";
import { fmtTime, timeAgo } from "@/lib/format";
import { CategoryChip, StatusBadge, VerdictBadge, verdictText } from "./badges";
import type { Run } from "./types";
import { compareVerdict, overlappingRuns } from "./verdict";

export function RunHistory({ runs, error, loading, retry, nowS }: { runs: Run[] | null; error: Error | null; loading: boolean; retry: () => void; nowS: number }) {
  return (
    <Card title="Run history" subtitle="Most recent runs, newest first. Open a run to compare the observed verdict with the expected one." pad={false}>
      {error && !runs ? (
        <div className="p-4">
          <ErrorBox error={error} retry={retry} />
        </div>
      ) : !runs && loading ? (
        <div className="px-4">
          <Spinner label="Loading runs…" />
        </div>
      ) : !runs?.length ? (
        <div className="p-4">
          <Empty>No scenario has been run yet in this environment.</Empty>
        </div>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-ink-700 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="px-3 py-2 font-medium">Started</th>
                <th className="px-3 py-2 font-medium">Scenario</th>
                <th className="hidden px-3 py-2 font-medium md:table-cell">Target</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="hidden px-3 py-2 font-medium lg:table-cell">Expected</th>
                <th className="hidden px-3 py-2 font-medium lg:table-cell">Observed</th>
                <th className="px-3 py-2 font-medium">Verdict check</th>
                <th className="px-3 py-2 font-medium">
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-700/50">
              {runs.map((r) => {
                const v = compareVerdict(r, nowS);
                const ov = overlappingRuns(r, runs, nowS).length;
                return (
                  <tr key={r.id} className="hover:bg-ink-800/60">
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-300" title={fmtTime(r.started_at, true)}>
                      <div className="tabular-nums">{fmtTime(r.started_at)}</div>
                      <div className="text-[11px] text-slate-500">{timeAgo(r.started_at)}</div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="text-slate-100">{r.name}</div>
                      <div className="mt-0.5 flex items-center gap-2">
                        <CategoryChip category={r.category} />
                        <span className="font-mono text-[11px] text-slate-500">{r.id}</span>
                      </div>
                    </td>
                    <td className="hidden whitespace-nowrap px-3 py-2 font-mono text-xs text-slate-300 md:table-cell">{r.asset_id ?? "–"}</td>
                    <td className="px-3 py-2">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="hidden px-3 py-2 text-xs text-slate-300 lg:table-cell">{verdictText(r.expected_verdict)}</td>
                    <td className="hidden px-3 py-2 text-xs text-slate-300 lg:table-cell">
                      {v.primary ? verdictText(v.primary) : r.incidents.length === 0 ? <span className="text-slate-500">no incident</span> : "–"}
                      {r.incidents.length > 1 && <span className="ml-1 text-slate-500">(+{r.incidents.length - 1})</span>}
                    </td>
                    <td className="px-3 py-2">
                      <VerdictBadge state={v.state} />
                      {ov > 0 && v.state !== "not_evaluated" && <div className="mt-0.5 text-[11px] text-slate-500" title="Evidence from overlapping runs can be combined in the same incident">overlapped {ov} other run{ov === 1 ? "" : "s"}</div>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      <Link href={`/app/simulation-lab/runs/${r.id}`} className="text-xs text-brand-300 underline">
                        Details
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
