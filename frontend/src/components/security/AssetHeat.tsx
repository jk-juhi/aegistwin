"use client";
import { useMemo } from "react";
import { Empty } from "@/components/ui";
import { useLive } from "@/lib/live";
import { cn } from "@/lib/format";
import { SEVERITY_RANK, SEV_COLOR } from "./shared";
import type { AssetLite, SecEvent, SecSummary } from "./types";

/**
 * Per-asset security heat. `level` is the engine's decaying 0..1 security level (live, from the telemetry frame; falls back to
 * /security/summary). Counts come from the non-info events in the selected window.
 */
export function AssetHeat({ summary, events, assets, windowLabel, onPick }: { summary: SecSummary | null; events: SecEvent[]; assets: AssetLite[]; windowLabel: string; onPick: (assetId: string) => void }) {
  const { frame } = useLive();
  const rows = useMemo(() => {
    const names = new Map(assets.map((a) => [a.id, a.name]));
    const level = new Map<string, number>();
    for (const r of summary?.asset_risk ?? []) level.set(r.asset_id, r.level);
    if (frame) {
      // the live frame is fresher than the polled summary; an asset missing from the frame has decayed to ~0
      level.clear();
      for (const [k, v] of Object.entries(frame.security)) level.set(k, v);
    }
    const agg = new Map<string, { n: number; max: number }>();
    for (const e of events) {
      const a = agg.get(e.asset_id) ?? { n: 0, max: 0 };
      a.n += 1;
      a.max = Math.max(a.max, SEVERITY_RANK[e.severity] ?? 0);
      agg.set(e.asset_id, a);
    }
    const ids = new Set([...level.keys(), ...agg.keys()]);
    const sevName = ["info", "low", "medium", "high", "critical"];
    return [...ids]
      .map((id) => ({ id, name: names.get(id), level: level.get(id) ?? 0, n: agg.get(id)?.n ?? 0, max: sevName[agg.get(id)?.max ?? 0] }))
      .sort((a, b) => b.level - a.level || b.n - a.n)
      .slice(0, 8);
  }, [summary, events, assets, frame]);

  if (!rows.length) return <Empty>No asset has security activity right now.</Empty>;
  return (
    <ul className="divide-y divide-ink-700/50">
      {rows.map((r) => (
        <li key={r.id}>
          <button onClick={() => onPick(r.id)} className="grid w-full grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 rounded px-1 py-2 text-left hover:bg-ink-800/60" title={`Filter the feed to ${r.id}`}>
            <span className="min-w-0 truncate">
              <span className="font-mono text-xs text-slate-100">{r.id}</span>
              {r.name && <span className="ml-1.5 text-xs text-slate-500">{r.name}</span>}
            </span>
            <span className="text-right text-[11px] tabular-nums text-slate-400">
              {r.n} event{r.n === 1 ? "" : "s"}
              {r.n > 0 && <span className="ml-1.5 inline-block rounded px-1 uppercase" style={{ color: SEV_COLOR[r.max], boxShadow: `inset 0 0 0 1px ${SEV_COLOR[r.max]}55` }}>{r.max}</span>}
            </span>
            <span className="col-span-2 flex items-center gap-2">
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-ink-700" role="meter" aria-label={`Security level of ${r.id}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(r.level * 100)}>
                <span className={cn("block h-full rounded-full", r.level >= 0.66 ? "bg-rose-400" : r.level >= 0.33 ? "bg-orange-400" : r.level > 0 ? "bg-violet-400" : "bg-ink-600")} style={{ width: `${Math.max(r.level > 0 ? 3 : 0, r.level * 100)}%` }} />
              </span>
              <span className="w-9 text-right text-[11px] tabular-nums text-slate-300">{Math.round(r.level * 100)}%</span>
            </span>
          </button>
        </li>
      ))}
      <li className="pt-2 text-[11px] leading-relaxed text-slate-500">
        Bar = live security level (decays over about 3 minutes after the last event). Counts = non-info events in the last {windowLabel}. Click an asset to filter the feed.
      </li>
    </ul>
  );
}
