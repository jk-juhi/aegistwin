"use client";
import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Empty } from "@/components/ui";
import { COLORS } from "@/components/charts";
import { SEV_COLOR } from "./shared";
import type { SecSummary } from "./types";

const ORDER = ["info", "low", "medium", "high", "critical"] as const;
const tick = (v: number) => new Date(v * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** Stacked event-rate chart (events per time bucket by severity). Empty buckets are filled so the time axis is even. */
export function SeverityChart({ summary, showInfo, height = 220 }: { summary: SecSummary; showInfo: boolean; height?: number }) {
  const sevs = ORDER.filter((s) => showInfo || s !== "info");
  const data = useMemo(() => {
    const b = summary.bucket_s;
    const map = new Map(summary.timeline.map((r) => [r.t, r]));
    const end = Math.floor(Date.now() / 1000 / b) * b;
    const start = end - Math.floor((summary.window_minutes * 60) / b) * b;
    const out: Record<string, number>[] = [];
    for (let t = start; t <= end; t += b) {
      const r = map.get(t);
      out.push({ t, ...Object.fromEntries(ORDER.map((s) => [s, r?.[s] ?? 0])) });
    }
    return out;
  }, [summary]);
  const total = data.reduce((n, r) => n + sevs.reduce((m, s) => m + r[s], 0), 0);
  if (total === 0) return <Empty>No {showInfo ? "" : "non-info "}events in this window. Launch a scenario from the Simulation Lab to generate some.</Empty>;
  const label = `Stacked bar chart of ${total} events per ${summary.bucket_s} second bucket, by severity (${sevs.join(", ")}).`;
  return (
    <div>
      <div style={{ height }} role="img" aria-label={label}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: 0 }} barCategoryGap={1}>
            <CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="t" tickFormatter={tick} stroke={COLORS.axis} fontSize={11} tickLine={false} minTickGap={48} />
            <YAxis allowDecimals={false} stroke={COLORS.axis} fontSize={11} tickLine={false} axisLine={false} width={32} />
            <Tooltip
              cursor={{ fill: "rgba(148,163,184,0.08)" }}
              contentStyle={{ background: "#0e1626", border: "1px solid #2a3b5c", borderRadius: 8, fontSize: 12 }}
              labelFormatter={(v) => `${new Date(Number(v) * 1000).toLocaleTimeString()} (+${summary.bucket_s}s)`}
            />
            {sevs.map((s) => (
              <Bar key={s} dataKey={s} name={s} stackId="sev" fill={SEV_COLOR[s]} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
        {sevs.map((s) => (
          <li key={s} className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: SEV_COLOR[s] }} />
            {s}
          </li>
        ))}
        <li className="ml-auto text-slate-500">bucket = {summary.bucket_s >= 60 ? `${Math.round(summary.bucket_s / 60)} min` : `${summary.bucket_s} s`}</li>
      </ul>
    </div>
  );
}
