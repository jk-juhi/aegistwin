"use client";
import { Square } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AssetLink } from "@/components/asset";
import { Button, Card, Empty } from "@/components/ui";
import { post } from "@/lib/api";
import type { LiveScenario } from "@/lib/live";
import { CategoryChip, fmtDur } from "./badges";
import type { Scenario } from "./types";

/** Live progress of running scenarios (from the 1 Hz WebSocket frame, or from /simulation/runs when the socket is down). */
export function RunningPanel({ running, scenarios, live, onStopped, canStop }: { running: LiveScenario[]; scenarios: Scenario[]; live: boolean; onStopped: () => void; canStop: boolean }) {
  const [stopping, setStopping] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const stop = async (id: string) => {
    setStopping(id);
    setErrors((e) => ({ ...e, [id]: "" }));
    try {
      await post(`/simulation/runs/${id}/stop`);
      onStopped();
    } catch (e) {
      setErrors((x) => ({ ...x, [id]: e instanceof Error ? e.message : String(e) }));
    } finally {
      setStopping(null);
    }
  };

  return (
    <Card title="Running scenarios" subtitle={live ? "Live progress, updated every second" : "Live connection unavailable – polling every few seconds"} actions={<span className="text-xs tabular-nums text-slate-400">{running.length} running</span>}>
      {running.length === 0 ? (
        <Empty>{canStop ? "No scenario is running. Launch one below; its progress shows up here." : "No scenario is running right now."}</Empty>
      ) : (
        <ul className="space-y-3">
          {running.map((r) => {
            const def = scenarios.find((s) => s.key === r.key);
            const pct = r.duration_s > 0 ? Math.min(100, (r.elapsed_s / r.duration_s) * 100) : 0;
            return (
              <li key={r.id} className="rounded-lg border border-ink-700 bg-ink-900/60 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-slate-100">{def?.name ?? r.key}</span>
                      <CategoryChip category={def?.category} />
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-slate-400">
                      <span className="font-mono">{r.key}</span>
                      {r.asset_id && <AssetLink id={r.asset_id} />}
                      <Link href={`/app/simulation-lab/runs/${r.id}`} className="font-mono text-brand-300 underline">
                        {r.id}
                      </Link>
                    </div>
                  </div>
                  {canStop && (
                    <Button size="sm" variant="danger" onClick={() => void stop(r.id)} disabled={stopping === r.id} aria-label={`Stop scenario ${def?.name ?? r.key}`}>
                      <Square size={12} aria-hidden="true" /> {stopping === r.id ? "Stopping…" : "Stop"}
                    </Button>
                  )}
                </div>
                <div className="mt-2.5 flex items-center gap-3">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-ink-700" role="progressbar" aria-label={`${def?.name ?? r.key} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
                    <div className="h-full rounded-full bg-brand-400 transition-[width] duration-700 ease-linear motion-reduce:transition-none" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="w-24 text-right text-xs tabular-nums text-slate-300">
                    {fmtDur(r.elapsed_s)} / {fmtDur(r.duration_s)}
                  </span>
                </div>
                {errors[r.id] && (
                  <p role="alert" className="mt-2 text-xs text-rose-300">
                    {errors[r.id]}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {running.length > 1 && (
        <p className="mt-3 text-[11px] leading-relaxed text-slate-500">Several scenarios are running at once. The platform correlates all evidence together, so their incidents can mix; run one at a time for a clean expected-vs-observed check.</p>
      )}
    </Card>
  );
}
