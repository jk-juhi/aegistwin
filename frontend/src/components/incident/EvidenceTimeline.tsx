"use client";
import { useMemo, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/format";
import { COLORS } from "@/components/charts";
import { DomainLegend, useElementWidth } from "./parts";
import type { GraphEdge, GraphNode } from "./types";
import { DOMAIN_COLOR, clock, edgeFactors, impactOf, kindLabel, nodeMap, relSeconds } from "./util";

interface Placed { n: GraphNode; x: number; y: number; r: number }
type Hover = { kind: "node"; id: string; x: number; y: number } | { kind: "edge"; i: number; x: number; y: number } | null;

const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200];

/** Two swim-lanes (operational on top, security below) on a shared time axis. Edges are drawn between linked nodes: thickness = weight, hover = factors. */
export function EvidenceTimeline({ nodes, edges = [], compact = false, selectedId, onSelect, list = false }: {
  nodes: GraphNode[]; edges?: GraphEdge[]; compact?: boolean; selectedId?: string | null; onSelect?: (id: string) => void; list?: boolean;
}) {
  const [ref, W] = useElementWidth<HTMLDivElement>(compact ? 380 : 860);
  const [hover, setHover] = useState<Hover>(null);
  const byId = useMemo(() => nodeMap(nodes), [nodes]);

  const layout = useMemo(() => {
    const rMin = compact ? 3.5 : 5;
    const rMax = compact ? 8 : 13;
    const padL = compact ? 58 : 92;
    const padR = 14;
    const pitch = compact ? 21 : 30;
    const maxRows = compact ? 3 : 5;
    const t0 = nodes.length ? Math.min(...nodes.map((n) => n.ts)) : 0;
    const t1 = nodes.length ? Math.max(...nodes.map((n) => n.ts)) : 0;
    const span = Math.max(1e-6, t1 - t0);
    const x0 = padL + rMax + 2;
    const x1 = Math.max(x0 + 10, W - padR - rMax - 2);
    const xOf = (t: number) => (t1 - t0 < 1 ? (x0 + x1) / 2 : x0 + ((t - t0) / span) * (x1 - x0));
    const rOf = (n: GraphNode) => rMin + (rMax - rMin) * impactOf(n);

    const lane = (dom: "operational" | "security") => {
      const ns = nodes.filter((n) => n.domain === dom).sort((a, b) => a.ts - b.ts);
      const last: number[] = [];
      const placed: (Placed & { row: number })[] = [];
      for (const n of ns) {
        const x = xOf(n.ts);
        const r = rOf(n);
        let row = last.findIndex((lx) => x - lx >= r * 2 + 2);
        if (row === -1) row = last.length < maxRows ? last.length : last.indexOf(Math.min(...last));
        last[row] = x + r;
        placed.push({ n, x, y: 0, r, row });
      }
      return { placed, rows: Math.max(1, Math.min(maxRows, last.length)) };
    };
    const op = lane("operational");
    const sec = lane("security");
    const laneGap = compact ? 44 : 64;
    const topPad = compact ? 8 : 12;
    const opH = op.rows * pitch + 8;
    const secH = sec.rows * pitch + 8;
    const opTop = topPad;
    const secTop = opTop + opH + laneGap;
    for (const p of op.placed) p.y = opTop + 4 + pitch / 2 + p.row * pitch;
    for (const p of sec.placed) p.y = secTop + 4 + pitch / 2 + p.row * pitch;
    const axisY = secTop + secH + 6;
    const height = axisY + (compact ? 16 : 22);
    const pos = new Map<string, Placed>();
    [...op.placed, ...sec.placed].forEach((p) => pos.set(p.n.id, p));

    // time ticks (relative to first evidence)
    const ticks: { x: number; label: string }[] = [];
    if (t1 - t0 >= 1) {
      const maxTicks = Math.max(2, Math.floor((x1 - x0) / (compact ? 70 : 90)));
      const step = STEPS.find((s) => span / s <= maxTicks) ?? STEPS[STEPS.length - 1];
      for (let s = 0; s <= span + 1e-6; s += step) ticks.push({ x: xOf(t0 + s), label: s === 0 ? "T0" : s < 90 ? `+${s}s` : `+${Math.floor(s / 60)}m${s % 60 ? ` ${s % 60}s` : ""}` });
    } else if (nodes.length) ticks.push({ x: (x0 + x1) / 2, label: "T0" });
    return { pos, opTop, opH, secTop, secH, height, axisY, padL, ticks, t0, t1, x0, x1 };
  }, [nodes, compact, W]);

  const edgesDrawn = useMemo(
    () =>
      edges
        .map((e, i) => ({ e, i, a: layout.pos.get(e.source), b: layout.pos.get(e.target) }))
        .filter((d): d is { e: GraphEdge; i: number; a: Placed; b: Placed } => !!d.a && !!d.b)
        .sort((p, q) => p.e.weight - q.e.weight),
    [edges, layout.pos],
  );

  const path = (a: Placed, b: Placed) => {
    if (a.n.domain !== b.n.domain) {
      const my = (a.y + b.y) / 2;
      return `M${a.x},${a.y} C${a.x},${my} ${b.x},${my} ${b.x},${b.y}`;
    }
    const dir = a.n.domain === "operational" ? -1 : 1;
    const h = Math.min(compact ? 14 : 26, Math.abs(a.x - b.x) / 3 + 6);
    const cy = (a.y + b.y) / 2 + dir * h;
    return `M${a.x},${a.y} Q${(a.x + b.x) / 2},${cy} ${b.x},${b.y}`;
  };

  const connected = useMemo(() => {
    if (hover?.kind !== "node") return null;
    const s = new Set<string>([hover.id]);
    edges.forEach((e) => { if (e.source === hover.id) s.add(e.target); if (e.target === hover.id) s.add(e.source); });
    return s;
  }, [hover, edges]);

  const keyHandler = (id: string) => (ev: KeyboardEvent) => {
    if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); onSelect?.(id); }
  };

  const sortedNodes = useMemo(() => [...nodes].sort((a, b) => a.ts - b.ts), [nodes]);
  const hoverEdge = hover?.kind === "edge" ? edges[hover.i] : null;
  const hoverNode = hover?.kind === "node" ? byId.get(hover.id) : null;

  if (!nodes.length) return <div className="text-xs text-slate-500">No evidence nodes.</div>;

  return (
    <div>
      <div ref={ref} className="relative">
        <svg width={W} height={layout.height} role="group" aria-label={`Evidence timeline in two lanes: ${nodes.filter((n) => n.domain === "operational").length} operational and ${nodes.filter((n) => n.domain === "security").length} security evidence items, ${edges.length} links`} className="block max-w-full overflow-visible">
          {/* lanes */}
          <rect x={0} y={layout.opTop} width={W} height={layout.opH} rx={6} fill={COLORS.ops} fillOpacity={0.06} />
          <rect x={0} y={layout.secTop} width={W} height={layout.secH} rx={6} fill={COLORS.sec} fillOpacity={0.07} />
          <text x={6} y={layout.opTop + 14} fontSize={compact ? 9.5 : 11} fontWeight={600} fill={COLORS.ops}>Operational</text>
          <text x={6} y={layout.secTop + 14} fontSize={compact ? 9.5 : 11} fontWeight={600} fill={COLORS.sec}>Security</text>
          {!compact && <text x={6} y={layout.opTop + 28} fontSize={9.5} fill="#8b9bb8">machine health</text>}
          {!compact && <text x={6} y={layout.secTop + 28} fontSize={9.5} fill="#8b9bb8">cyber / OT events</text>}
          {/* axis */}
          <line x1={layout.x0 - 6} x2={layout.x1 + 6} y1={layout.axisY} y2={layout.axisY} stroke="#2a3b5c" />
          {layout.ticks.map((t) => (
            <g key={t.label + t.x}>
              <line x1={t.x} x2={t.x} y1={layout.axisY} y2={layout.axisY + 4} stroke="#475569" />
              <text x={t.x} y={layout.axisY + (compact ? 13 : 15)} fontSize={compact ? 9 : 10} textAnchor="middle" fill="#8b9bb8">{t.label}</text>
            </g>
          ))}
          {/* edges */}
          <g fill="none">
            {edgesDrawn.map(({ e, i, a, b }) => {
              const cross = a.n.domain !== b.n.domain;
              const dim = hover?.kind === "node" ? !(e.source === hover.id || e.target === hover.id) : false;
              const hot = hover?.kind === "edge" && hover.i === i;
              const sw = (compact ? 0.6 : 0.8) + (compact ? 3.2 : 4.6) * e.weight;
              return (
                <g key={i}>
                  <path d={path(a, b)} stroke={cross ? COLORS.brand : "#64748b"} strokeWidth={sw} strokeLinecap="round" strokeOpacity={dim ? 0.07 : hot ? 1 : cross ? 0.3 + 0.55 * e.weight : 0.12 + 0.35 * e.weight} strokeDasharray={cross ? undefined : "3 3"} />
                  <path d={path(a, b)} stroke="transparent" strokeWidth={Math.max(10, sw + 6)} style={{ pointerEvents: "stroke" }}
                    onMouseEnter={(ev) => { const r = ev.currentTarget.ownerSVGElement?.getBoundingClientRect(); if (r) setHover({ kind: "edge", i, x: ev.clientX - r.left, y: ev.clientY - r.top }); }}
                    onMouseMove={(ev) => { const r = ev.currentTarget.ownerSVGElement?.getBoundingClientRect(); if (r) setHover({ kind: "edge", i, x: ev.clientX - r.left, y: ev.clientY - r.top }); }}
                    onMouseLeave={() => setHover(null)}>
                    <title>{`${byId.get(e.source)?.label ?? e.source} ↔ ${byId.get(e.target)?.label ?? e.target}: weight ${e.weight.toFixed(2)}`}</title>
                  </path>
                </g>
              );
            })}
          </g>
          {/* nodes */}
          {[...layout.pos.values()].map(({ n, x, y, r }) => {
            const color = DOMAIN_COLOR[n.domain];
            const sel = selectedId === n.id;
            const faded = connected ? !connected.has(n.id) : false;
            const interactive = !!onSelect;
            return (
              <g key={n.id} transform={`translate(${x},${y})`} opacity={faded ? 0.3 : 1} className={cn(interactive && "cursor-pointer")}
                role={interactive ? "button" : "img"} tabIndex={interactive ? 0 : undefined} aria-label={`${n.domain} evidence: ${n.label}, asset ${n.asset_id}, severity ${n.severity.toFixed(2)}, confidence ${n.confidence.toFixed(2)}`} aria-pressed={interactive ? sel : undefined}
                onClick={() => onSelect?.(n.id)} onKeyDown={interactive ? keyHandler(n.id) : undefined}
                onMouseEnter={() => setHover({ kind: "node", id: n.id, x, y })} onMouseLeave={() => setHover(null)} onFocus={() => setHover({ kind: "node", id: n.id, x, y })} onBlur={() => setHover(null)}>
                {sel && (n.domain === "operational" ? <circle r={r + 4} fill="none" stroke="#fff" strokeWidth={1.5} /> : <rect x={-(r + 4)} y={-(r + 4)} width={2 * (r + 4)} height={2 * (r + 4)} transform="rotate(45)" fill="none" stroke="#fff" strokeWidth={1.5} />)}
                {n.domain === "operational"
                  ? <circle r={r} fill={color} fillOpacity={0.85} stroke="#0a101c" strokeWidth={1.2} />
                  : <rect x={-r * 0.85} y={-r * 0.85} width={r * 1.7} height={r * 1.7} transform="rotate(45)" fill={color} fillOpacity={0.85} stroke="#0a101c" strokeWidth={1.2} />}
                <title>{`${n.label} (${n.asset_id})`}</title>
              </g>
            );
          })}
        </svg>
        {hover && (hoverNode || hoverEdge) && (
          <Tooltip x={hover.x} y={hover.y} W={W}>
            {hoverNode && <NodeTip n={hoverNode} t0={layout.t0} />}
            {hoverEdge && <EdgeTip e={hoverEdge} a={byId.get(hoverEdge.source)} b={byId.get(hoverEdge.target)} />}
          </Tooltip>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>T0 = {clock(layout.t0)} · span {relSeconds(layout.t1 - layout.t0).replace("+", "")}</span>
        <span>{edges.length} link{edges.length === 1 ? "" : "s"} (weight ≥ 0.12) · hover a line for its factors</span>
      </div>
      {!compact && <DomainLegend className="mt-1" />}
      {list && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">Evidence in time order</caption>
            <thead><tr className="border-b border-ink-700 text-[11px] uppercase tracking-wider text-slate-400"><th className="px-2 py-1.5 font-medium">T+</th><th className="px-2 py-1.5 font-medium">Domain / kind</th><th className="px-2 py-1.5 font-medium">Asset</th><th className="px-2 py-1.5 font-medium">Evidence</th><th className="px-2 py-1.5 text-right font-medium">Sev.</th><th className="px-2 py-1.5 text-right font-medium">Conf.</th></tr></thead>
            <tbody className="divide-y divide-ink-700/50">
              {sortedNodes.map((n) => (
                <tr key={n.id} className={cn("cursor-pointer hover:bg-ink-800/60", selectedId === n.id && "bg-ink-800")} onClick={() => onSelect?.(n.id)}>
                  <td className="whitespace-nowrap px-2 py-1.5 font-mono tabular-nums text-slate-300">{relSeconds(n.ts - layout.t0)}</td>
                  <td className="whitespace-nowrap px-2 py-1.5"><span className="inline-flex items-center gap-1.5"><svg width="10" height="10" aria-hidden>{n.domain === "operational" ? <circle cx="5" cy="5" r="4.5" fill={COLORS.ops} /> : <rect x="1.5" y="1.5" width="7" height="7" transform="rotate(45 5 5)" fill={COLORS.sec} />}</svg><span className="text-slate-200">{n.domain}</span><span className="text-slate-500">· {kindLabel(n.kind)}</span></span></td>
                  <td className="whitespace-nowrap px-2 py-1.5 font-mono text-slate-300">{n.asset_id}</td>
                  <td className="min-w-[220px] px-2 py-1.5">
                    {onSelect ? <button className="text-left text-slate-100 underline-offset-2 hover:underline" onClick={(ev) => { ev.stopPropagation(); onSelect(n.id); }}>{n.label}</button> : <span className="text-slate-100">{n.label}</span>}
                  </td>
                  <td className="px-2 py-1.5 text-right font-mono tabular-nums">{n.severity.toFixed(2)}</td>
                  <td className="px-2 py-1.5 text-right font-mono tabular-nums">{n.confidence.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function Tooltip({ x, y, W, children }: { x: number; y: number; W: number; children: React.ReactNode }) {
  const left = Math.max(4, Math.min(W - 290, x + 12));
  return (
    <div role="tooltip" className="pointer-events-none absolute z-20 w-[280px] rounded-lg border border-ink-600 bg-ink-900/95 p-2.5 text-xs shadow-xl" style={{ left, top: Math.max(0, y + 14) }}>
      {children}
    </div>
  );
}

export function NodeTip({ n, t0 }: { n: GraphNode; t0: number }) {
  return (
    <div>
      <div className="font-medium text-slate-100">{n.label}</div>
      <div className="mt-1 text-slate-400">{kindLabel(n.kind)} · {n.asset_id} · {relSeconds(n.ts - t0)} ({clock(n.ts)})</div>
      <div className="mt-1 font-mono text-slate-300">severity {n.severity.toFixed(2)} × confidence {n.confidence.toFixed(2)} = impact {impactOf(n).toFixed(2)}</div>
    </div>
  );
}

export function EdgeTip({ e, a, b }: { e: GraphEdge; a?: GraphNode; b?: GraphNode }) {
  const f = edgeFactors(e, a, b);
  const prod = f.temporal * f.topology * f.prior * (Number.isNaN(f.confidence) ? 1 : f.confidence) * f.bonus;
  return (
    <div>
      <div className="font-medium text-slate-100">Link weight {e.weight.toFixed(2)}</div>
      <div className="mt-1 text-slate-300">{a?.label ?? "?"} <span className="text-slate-500">↔</span> {b?.label ?? "?"}</div>
      <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 font-mono text-[11px]">
        <dt className="text-slate-400">temporal</dt><dd className="text-right">{f.temporal.toFixed(2)} <span className="text-slate-500">(Δt {f.dt >= 0 ? "+" : ""}{f.dt.toFixed(0)}s)</span></dd>
        <dt className="text-slate-400">topology</dt><dd className="text-right">{f.topology.toFixed(2)}</dd>
        <dt className="text-slate-400">type prior</dt><dd className="text-right">{f.prior.toFixed(2)}</dd>
        <dt className="text-slate-400">confidence</dt><dd className="text-right">{Number.isNaN(f.confidence) ? "–" : f.confidence.toFixed(2)}</dd>
        {f.bonus > 1 && (<><dt className="text-slate-400">security-first</dt><dd className="text-right">×{f.bonus.toFixed(1)}</dd></>)}
      </dl>
      <div className="mt-1 text-[10px] text-slate-500">product ≈ {Math.min(1, prod).toFixed(2)}; association strength only, not proof of cause</div>
    </div>
  );
}
