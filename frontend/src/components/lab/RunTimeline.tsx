"use client";
import { AlertTriangle, Flag, ShieldAlert, Siren, Square } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { SeverityBadge } from "@/components/ui";
import { get } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { SEVERITY_ORDER } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import { useLive } from "@/lib/live";
import type { SecEventsResp } from "@/components/security/types";
import type { Run } from "./types";
import { fmtDur } from "./badges";

interface Item {
  t: number;
  low?: boolean;
  kind: "start" | "event" | "alarm" | "incident" | "end";
  node: React.ReactNode;
}

/** Incident creation times (engineer+). Fails quietly: the timeline is still useful without them. */
function useIncidentTimes(ids: string[], enabled: boolean) {
  const [times, setTimes] = useState<Record<string, number>>({});
  const key = ids.join(",");
  useEffect(() => {
    if (!enabled || !key) return;
    const ac = new AbortController();
    const wanted = key.split(",");
    void Promise.all(
      wanted.map(async (id) => {
        try {
          const r = await get<{ created_at: string }>(`/incidents/${id}`, undefined, ac.signal);
          return [id, new Date(r.created_at).getTime() / 1000] as const;
        } catch {
          return null;
        }
      }),
    ).then((rows) => {
      if (!ac.signal.aborted) setTimes(Object.fromEntries(rows.filter((r): r is readonly [string, number] => !!r)));
    });
    return () => ac.abort();
  }, [key, enabled]);
  return times;
}

/**
 * The run API does not store a step-by-step log, so this timeline is assembled from data that is available:
 * security events tagged with the run id (analyst+), incident creation times (engineer+) and anomaly alarms this browser session saw.
 */
export function RunTimeline({ run, nowS }: { run: Run; nowS: number }) {
  const { can } = useAuth();
  const { alarms } = useLive();
  const canSec = can("read:security");
  const minutes = Math.min(1440, Math.ceil((nowS - run.started_at) / 60) + 2);
  const evs = useFetch<SecEventsResp>(canSec ? "/security/events" : null, { minutes, limit: 500 }, { intervalMs: run.status === "running" ? 4000 : undefined });
  const incIds = useMemo(() => run.incidents.map((i) => i.id), [run.incidents]);
  const incTimes = useIncidentTimes(incIds, can("read:incidents"));

  const [showLow, setShowLow] = useState(false);
  const items = useMemo(() => {
    const t0 = run.started_at;
    const rel = (t: number) => <span className="w-14 shrink-0 text-right font-mono text-[11px] tabular-nums text-slate-500">+{fmtDur(Math.max(0, t - t0))}</span>;
    const out: Item[] = [{ t: t0, kind: "start", node: <span>Run started{run.asset_id ? ` on ${run.asset_id}` : ""}</span> }];
    for (const e of evs.data?.events ?? []) {
      if (e.scenario_id !== run.id) continue;
      out.push({
        t: e.ts,
        low: (SEVERITY_ORDER.indexOf(e.severity) ?? 0) < 2,
        kind: "event",
        node: (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <SeverityBadge severity={e.severity} />
            <span className="font-mono text-[11px] text-slate-400">{e.asset_id}</span>
            <span>{e.title}</span>
          </span>
        ),
      });
    }
    for (const a of alarms) {
      if (!run.asset_id || a.asset_id !== run.asset_id || a.ts < t0 - 1 || a.ts > (run.ended_at ?? nowS) + 120) continue;
      out.push({ t: a.ts, kind: "alarm", node: <span>Anomaly alarm {a.state === "start" ? "raised" : "cleared"} on {a.asset_id} <span className="text-slate-500">(seen live in this browser session)</span></span> });
    }
    for (const i of run.incidents) {
      const t = incTimes[i.id];
      if (t) {
        out.push({
          t,
          kind: "incident",
          node: (
            <span>
              Incident{" "}
              <Link href={`/app/incidents/${i.id}`} className="font-mono text-brand-300 underline">
                {i.id}
              </Link>{" "}
              opened – <span className="text-slate-400">{i.title}</span>
            </span>
          ),
        });
      }
    }
    if (run.ended_at) out.push({ t: run.ended_at, kind: "end", node: <span>Run {run.status === "stopped" ? "stopped" : "completed"}</span> });
    return out.sort((a, b) => (a.kind === "start" ? -Infinity : a.t) - (b.kind === "start" ? -Infinity : b.t) || 0).map((it, i) => ({ ...it, key: i, rel: rel(it.t) }));
  }, [run, evs.data, alarms, incTimes, nowS]);

  const nLow = items.filter((i) => i.low).length;
  const shown = showLow ? items : items.filter((i) => !i.low);
  const icon = (k: Item["kind"]) => {
    const p = { size: 14, "aria-hidden": true } as const;
    return k === "start" ? <Flag {...p} className="text-brand-300" /> : k === "end" ? <Square {...p} className="text-slate-400" /> : k === "incident" ? <Siren {...p} className="text-rose-300" /> : k === "alarm" ? <AlertTriangle {...p} className="text-amber-300" /> : <ShieldAlert {...p} className="text-violet-300" />;
  };

  return (
    <div>
      {nLow > 0 && (
        <label className="mb-3 inline-flex items-center gap-1.5 text-xs text-slate-300">
          <input type="checkbox" checked={showLow} onChange={(e) => setShowLow(e.target.checked)} className="h-3.5 w-3.5 accent-sky-400" />
          Show {nLow} low / info event{nLow === 1 ? "" : "s"}
        </label>
      )}
      <ol className="space-y-2">
        {shown.map((it) => (
          <li key={it.key} className="flex items-start gap-2 text-xs text-slate-200">
            {it.rel}
            <span className="mt-0.5">{icon(it.kind)}</span>
            <span className="min-w-0 flex-1">{it.node}</span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
        The run API does not keep a step-by-step log. This timeline is assembled from {canSec ? "security events tagged with this run" : "the data your role can read (security events need the analyst role)"}, incident creation times and alarms seen live in this browser session, so it can be incomplete.
        {evs.data && evs.data.total > evs.data.events.length ? " Only the newest 500 events were searched." : ""}
      </p>
    </div>
  );
}
