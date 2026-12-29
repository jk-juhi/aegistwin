"use client";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, Area, AreaChart } from "recharts";

/** Chart palette used everywhere (colour is never the only cue: always add a legend/label). */
export const COLORS = { ops: "#f59e0b", sec: "#a78bfa", ok: "#34d399", bad: "#fb7185", brand: "#38bdf8", muted: "#64748b", grid: "#1c2a44", axis: "#64748b", series: ["#38bdf8", "#f59e0b", "#a78bfa", "#34d399", "#fb7185", "#f472b6"] };

export interface Series { key: string; label: string; color?: string; dashed?: boolean }

const tickTime = (v: number) => new Date(v * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** Multi-series time-series line chart. `data` rows carry the x value (epoch seconds) under `xKey`. */
export function TimeSeries({ data, series, xKey = "t", height = 220, yDomain, unit, thresholds = [], timeAxis = true, legend = true }: {
  data: Record<string, number | null | string>[]; series: Series[]; xKey?: string; height?: number; yDomain?: [number | "auto" | "dataMin" | "dataMax", number | "auto" | "dataMin" | "dataMax"];
  unit?: string; thresholds?: { y: number; label: string; color?: string }[]; timeAxis?: boolean; legend?: boolean;
}) {
  return (
    <div>
      <div style={{ height }} role="img" aria-label={`Chart: ${series.map((s) => s.label).join(", ")}`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 6, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey={xKey} type="number" domain={["dataMin", "dataMax"]} tickFormatter={timeAxis ? tickTime : undefined} stroke={COLORS.axis} fontSize={11} tickLine={false} minTickGap={48} />
            <YAxis stroke={COLORS.axis} fontSize={11} tickLine={false} axisLine={false} width={44} domain={yDomain ?? ["auto", "auto"]} unit={unit} />
            <Tooltip contentStyle={{ background: "#0e1626", border: "1px solid #2a3b5c", borderRadius: 8, fontSize: 12 }} labelFormatter={(v) => (timeAxis ? new Date(Number(v) * 1000).toLocaleTimeString() : String(v))} formatter={(v) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : v)} />
            {thresholds.map((t) => <ReferenceLine key={t.label} y={t.y} stroke={t.color ?? COLORS.bad} strokeDasharray="4 4" label={{ value: t.label, fill: t.color ?? COLORS.bad, fontSize: 10, position: "insideTopRight" }} />)}
            {series.map((s, i) => <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color ?? COLORS.series[i % COLORS.series.length]} strokeWidth={1.8} strokeDasharray={s.dashed ? "5 4" : undefined} dot={false} isAnimationActive={false} connectNulls />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {legend && series.length > 1 && (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
          {series.map((s, i) => <li key={s.key} className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-4" style={{ background: s.color ?? COLORS.series[i % COLORS.series.length] }} />{s.label}</li>)}
        </ul>
      )}
    </div>
  );
}

/** Tiny inline trend line (no axes). */
export function Sparkline({ values, color = COLORS.brand, height = 28, width = 96 }: { values: (number | null | undefined)[]; color?: string; height?: number; width?: number }) {
  const data = values.map((v, i) => ({ i, v: v ?? null }));
  return (
    <div style={{ width, height }} aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 2, left: 0 }}>
          <defs><linearGradient id={`sp-${color.slice(1)}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.35} /><stop offset="100%" stopColor={color} stopOpacity={0} /></linearGradient></defs>
          <YAxis hide domain={["auto", "auto"]} />
          <Area type="monotone" dataKey="v" stroke={color} strokeWidth={1.5} fill={`url(#sp-${color.slice(1)})`} dot={false} isAnimationActive={false} connectNulls />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
