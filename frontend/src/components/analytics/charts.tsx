"use client";
import { Area, CartesianGrid, ComposedChart, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { COLORS } from "@/components/charts";
import { fmtNum } from "@/lib/format";
import type { RulPoint } from "./types";

const tooltipStyle = { background: "#0e1626", border: "1px solid #2a3b5c", borderRadius: 8, fontSize: 12 };
const tickClock = (v: number) => new Date(v * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export interface Mark { t: number; label: string; color?: string }

/** Small single-metric time series with optional shaded spike windows and vertical event marks. `data.t` is epoch seconds. */
export function MetricChart({ title, data, dataKey, unit, color, height = 120, shade = [], marks = [], summary, yMin }: {
  title: string; data: { t: number; [k: string]: number | null }[]; dataKey: string; unit: string; color: string; height?: number; shade?: { t0: number; t1: number }[]; marks?: Mark[]; summary: string; yMin?: number;
}) {
  return (
    <figure className="min-w-0">
      <figcaption className="mb-1 flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium text-slate-200">{title}</span>
        <span className="truncate text-slate-500">{summary}</span>
      </figcaption>
      <div style={{ height }} role="img" aria-label={`${title}: ${summary}`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 4, right: 6, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="t" type="number" domain={["dataMin", "dataMax"]} tickFormatter={tickClock} stroke={COLORS.axis} fontSize={10} tickLine={false} minTickGap={36} />
            <YAxis stroke={COLORS.axis} fontSize={10} tickLine={false} axisLine={false} width={38} domain={[yMin ?? "auto", "auto"]} tickFormatter={(v: number) => fmtNum(v, v < 10 ? 1 : 0)} />
            <Tooltip contentStyle={tooltipStyle} labelFormatter={(v) => new Date(Number(v) * 1000).toLocaleTimeString()} formatter={(v) => [typeof v === "number" ? `${fmtNum(v, 2)} ${unit}` : String(v), title]} />
            {shade.map((s, i) => <ReferenceArea key={i} x1={s.t0} x2={s.t1} fill={COLORS.bad} fillOpacity={0.3} stroke={COLORS.bad} strokeOpacity={0.7} />)}
            {marks.map((m, i) => <ReferenceLine key={`${m.t}-${i}`} x={m.t} stroke={m.color ?? COLORS.sec} strokeDasharray="3 3" label={{ value: m.label, fill: m.color ?? COLORS.sec, fontSize: 9, position: "insideTopLeft" }} />)}
            <Line type="monotone" dataKey={dataKey} stroke={color} strokeWidth={1.8} dot={false} isAnimationActive={false} connectNulls />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

/** RUL chart: predicted RUL with conformal interval band vs. true RUL (clipped) across cycles. */
export function RulChart({ points, clip, height = 280 }: { points: RulPoint[]; clip?: number | null; height?: number }) {
  const data = points.map((p) => ({ cycle: p.cycle, pred: p.rul_pred, band: [p.rul_low, p.rul_high] as [number, number], truth: p.rul_true }));
  return (
    <div>
      <div style={{ height }} role="img" aria-label={`Remaining useful life by cycle: predicted with interval versus true (clipped). ${points.length} points.`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 14, bottom: 4, left: 0 }}>
            <CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="cycle" type="number" domain={["dataMin", "dataMax"]} stroke={COLORS.axis} fontSize={11} tickLine={false} allowDecimals={false} label={{ value: "cycle", position: "insideBottomRight", offset: -2, fill: COLORS.axis, fontSize: 10 }} />
            <YAxis stroke={COLORS.axis} fontSize={11} tickLine={false} axisLine={false} width={44} domain={[0, (max: number) => Math.ceil(Math.max(max, clip ?? 0) / 25) * 25]} label={{ value: "RUL (cycles)", angle: -90, position: "insideLeft", offset: 12, fill: COLORS.axis, fontSize: 10 }} />
            <Tooltip
              contentStyle={tooltipStyle}
              labelFormatter={(v) => `cycle ${v}`}
              formatter={(v, name) => (Array.isArray(v) ? [`${fmtNum(Number(v[0]), 1)} – ${fmtNum(Number(v[1]), 1)}`, name] : [fmtNum(Number(v), 1), name])}
            />
            {clip ? <ReferenceLine y={clip} stroke={COLORS.muted} strokeDasharray="2 4" label={{ value: `RUL cap ${clip}`, fill: COLORS.muted, fontSize: 10, position: "insideTopRight" }} /> : null}
            <Area type="monotone" dataKey="band" name="Prediction interval" stroke="none" fill={COLORS.brand} fillOpacity={0.22} isAnimationActive={false} />
            <Line type="monotone" dataKey="truth" name="True RUL (clipped)" stroke={COLORS.ok} strokeWidth={1.8} strokeDasharray="5 4" dot={{ r: 2.5 }} isAnimationActive={false} />
            <Line type="monotone" dataKey="pred" name="Predicted RUL" stroke={COLORS.brand} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
        <li className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-4 bg-sky-400" />Predicted RUL</li>
        <li className="flex items-center gap-1.5"><span className="inline-block h-2 w-4 rounded-sm bg-sky-400/25" />Prediction interval</li>
        <li className="flex items-center gap-1.5"><span className="inline-block w-4 border-t-2 border-dashed border-emerald-400" />True RUL (clipped)</li>
      </ul>
    </div>
  );
}
