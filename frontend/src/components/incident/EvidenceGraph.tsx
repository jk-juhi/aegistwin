"use client";
import { useMemo, useState, type KeyboardEvent } from "react";
import { COLORS } from "@/components/charts";
import { cn } from "@/lib/format";
import { EdgeTip, NodeTip, Tooltip } from "./EvidenceTimeline";
import { DomainLegend, useElementWidth } from "./parts";
import type { GraphEdge, GraphNode } from "./types";
import { DOMAIN_COLOR, impactOf, nodeMap } from "./util";

interface P { x: number; y: number }

/** Deterministic Fruchterman–Reingold layout with a soft pull of each domain towards its own column (operational left, security right). */
function layout(nodes: GraphNode[], edges: GraphEdge[], W: number, H: number): Map<string, P> {
  const n = nodes.length;
  const pos = new Map<string, P>();
  if (!n) return pos;
  const ordered = [...nodes].sort((a, b) => a.ts - b.ts);
  const colX = { operational: W * 0.3, security: W * 0.7 };
  const cnt = { operational: 0, security: 0 };
  const total = { operational: nodes.filter((x) => x.domain === "operational").length, security: nodes.filter((x) => x.domain === "security").length };
  for (const nd of ordered) {
    const i = cnt[nd.domain]++;
    pos.set(nd.id, { x: colX[nd.domain] + (i % 2 ? 18 : -18), y: H * 0.12 + ((i + 0.5) / Math.max(1, total[nd.domain])) * H * 0.76 });
  }
  const k = Math.sqrt((W * H) / n) * 0.55;
  const idx = new Map(nodes.map((nd, i) => [nd.id, i]));
  const es = edges.filter((e) => idx.has(e.source) && idx.has(e.target));
  const ITER = 320;
  for (let it = 0; it < ITER; it++) {
    const temp = (1 - it / ITER) * Math.min(W, H) * 0.08 + 0.4;
    const disp = new Map<string, P>(nodes.map((nd) => [nd.id, { x: 0, y: 0 }]));
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = pos.get(nodes[i].id)!, b = pos.get(nodes[j].id)!;
        let dx = a.x - b.x, dy = a.y - b.y;
        let d = Math.hypot(dx, dy);
        if (d < 0.01) { dx = (i % 2 ? 1 : -1) * 0.1; dy = 0.1; d = 0.15; }
        const f = (k * k) / d;
        const da = disp.get(nodes[i].id)!, db = disp.get(nodes[j].id)!;
        da.x += (dx / d) * f; da.y += (dy / d) * f; db.x -= (dx / d) * f; db.y -= (dy / d) * f;
      }
    }
    for (const e of es) {
      const a = pos.get(e.source)!, b = pos.get(e.target)!;
      const dx = a.x - b.x, dy = a.y - b.y;
      const d = Math.max(0.01, Math.hypot(dx, dy));
      const f = ((d * d) / k) * (0.25 + e.weight);
      const da = disp.get(e.source)!, db = disp.get(e.target)!;
      da.x -= (dx / d) * f; da.y -= (dy / d) * f; db.x += (dx / d) * f; db.y += (dy / d) * f;
    }
    for (const nd of nodes) {
      const p = pos.get(nd.id)!, d = disp.get(nd.id)!;
      d.x += (colX[nd.domain] - p.x) * 0.9; // column pull
      d.y += (H / 2 - p.y) * 0.15;
      const len = Math.max(0.01, Math.hypot(d.x, d.y));
      const step = Math.min(len, temp);
      p.x += (d.x / len) * step;
      p.y += (d.y / len) * step;
    }
  }
  // fit to the canvas
  const xs = [...pos.values()].map((p) => p.x), ys = [...pos.values()].map((p) => p.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const padX = 46, padY = 34;
  const sx = maxX - minX < 1 ? 0 : (W - 2 * padX) / (maxX - minX);
  const sy = maxY - minY < 1 ? 0 : (H - 2 * padY) / (maxY - minY);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  for (const p of pos.values()) {
    p.x = W / 2 + (p.x - cx) * (sx ? Math.min(sx, 2.2) : 1);
    p.y = H / 2 + (p.y - cy) * (sy ? Math.min(sy, 2.2) : 1);
  }
  return pos;
}

type Hover = { kind: "node"; id: string; x: number; y: number } | { kind: "edge"; i: number; x: number; y: number } | null;

/** Evidence graph: nodes coloured/shaped by domain (operational amber circle, security violet diamond), sized by severity × confidence, edges weighted. */
export function EvidenceGraph({ nodes, edges, selectedId, onSelect, height = 380 }: { nodes: GraphNode[]; edges: GraphEdge[]; selectedId?: string | null; onSelect?: (id: string) => void; height?: number }) {
  const [ref, W] = useElementWidth<HTMLDivElement>(820);
  const [hover, setHover] = useState<Hover>(null);
  const [within, setWithin] = useState<boolean | null>(null);
  const showWithin = within ?? edges.length <= 30;
  const H = Math.round((W < 520 ? height * 0.85 : height) + Math.min(220, Math.max(0, nodes.length - 10) * 7));
  const byId = useMemo(() => nodeMap(nodes), [nodes]);
  const sig = useMemo(() => nodes.map((n) => `${n.id}:${n.domain}:${n.ts}`).join("|") + "#" + edges.map((e) => `${e.source}>${e.target}:${e.weight}`).join("|"), [nodes, edges]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pos = useMemo(() => layout(nodes, edges, W, H), [sig, W, H]);

  const rOf = (nd: GraphNode) => 6 + 10 * impactOf(nd);
  const key = (id: string) => (ev: KeyboardEvent) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); onSelect?.(id); } };
  const hoverEdge = hover?.kind === "edge" ? edges[hover.i] : null;
  const hoverNode = hover?.kind === "node" ? byId.get(hover.id) : null;
  const t0 = nodes.length ? Math.min(...nodes.map((n) => n.ts)) : 0;
  const neigh = useMemo(() => {
    if (hover?.kind !== "node") return null;
    const s = new Set<string>([hover.id]);
    edges.forEach((e) => { if (e.source === hover.id) s.add(e.target); if (e.target === hover.id) s.add(e.source); });
    return s;
  }, [hover, edges]);

  if (!nodes.length) return <div className="text-xs text-slate-500">No evidence nodes.</div>;
  const sorted = [...edges.entries()]
    .filter(([, e]) => showWithin || byId.get(e.source)?.domain !== byId.get(e.target)?.domain)
    .sort((a, b) => a[1].weight - b[1].weight);

  return (
    <div>
      <div ref={ref} className="relative">
        <svg width={W} height={H} role="group" aria-label={`Evidence graph with ${nodes.length} nodes and ${edges.length} weighted links. Operational evidence on the left, security evidence on the right.`} className="block max-w-full overflow-visible rounded-lg bg-ink-900/60">
          <text x={W * 0.3} y={16} textAnchor="middle" fontSize={10.5} fontWeight={600} fill={COLORS.ops}>Operational</text>
          <text x={W * 0.7} y={16} textAnchor="middle" fontSize={10.5} fontWeight={600} fill={COLORS.sec}>Security</text>
          <g fill="none">
            {sorted.map(([i, e]) => {
              const a = pos.get(e.source), b = pos.get(e.target);
              if (!a || !b) return null;
              const cross = byId.get(e.source)?.domain !== byId.get(e.target)?.domain;
              const dim = hover?.kind === "node" ? !(e.source === hover.id || e.target === hover.id) : false;
              const hot = hover?.kind === "edge" && hover.i === i;
              const sw = 0.8 + 6 * e.weight;
              const move = (ev: React.MouseEvent<SVGLineElement>) => { const r = ev.currentTarget.ownerSVGElement?.getBoundingClientRect(); if (r) setHover({ kind: "edge", i, x: ev.clientX - r.left, y: ev.clientY - r.top }); };
              return (
                <g key={i}>
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={cross ? COLORS.brand : "#64748b"} strokeWidth={sw} strokeLinecap="round" strokeDasharray={cross ? undefined : "4 3"} strokeOpacity={dim ? 0.06 : hot ? 1 : cross ? 0.3 + 0.6 * e.weight : 0.15 + 0.4 * e.weight} />
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={Math.max(12, sw + 6)} style={{ pointerEvents: "stroke" }} onMouseEnter={move} onMouseMove={move} onMouseLeave={() => setHover(null)}>
                    <title>{`${byId.get(e.source)?.label} ↔ ${byId.get(e.target)?.label}: weight ${e.weight.toFixed(2)}`}</title>
                  </line>
                </g>
              );
            })}
          </g>
          {nodes.map((nd) => {
            const p = pos.get(nd.id);
            if (!p) return null;
            const r = rOf(nd);
            const sel = selectedId === nd.id;
            const faded = neigh ? !neigh.has(nd.id) : false;
            const color = DOMAIN_COLOR[nd.domain];
            const interactive = !!onSelect;
            return (
              <g key={nd.id} transform={`translate(${p.x},${p.y})`} opacity={faded ? 0.3 : 1} className={cn(interactive && "cursor-pointer")}
                role={interactive ? "button" : "img"} tabIndex={interactive ? 0 : undefined} aria-pressed={interactive ? sel : undefined}
                aria-label={`${nd.domain} evidence: ${nd.label}, asset ${nd.asset_id}, severity ${nd.severity.toFixed(2)}, confidence ${nd.confidence.toFixed(2)}`}
                onClick={() => onSelect?.(nd.id)} onKeyDown={interactive ? key(nd.id) : undefined}
                onMouseEnter={() => setHover({ kind: "node", id: nd.id, x: p.x, y: p.y })} onMouseLeave={() => setHover(null)} onFocus={() => setHover({ kind: "node", id: nd.id, x: p.x, y: p.y })} onBlur={() => setHover(null)}>
                {sel && (nd.domain === "operational" ? <circle r={r + 5} fill="none" stroke="#fff" strokeWidth={1.8} /> : <rect x={-(r + 5)} y={-(r + 5)} width={2 * (r + 5)} height={2 * (r + 5)} transform="rotate(45)" fill="none" stroke="#fff" strokeWidth={1.8} />)}
                {nd.domain === "operational"
                  ? <circle r={r} fill={color} fillOpacity={0.88} stroke="#0a101c" strokeWidth={1.5} />
                  : <rect x={-r * 0.85} y={-r * 0.85} width={r * 1.7} height={r * 1.7} transform="rotate(45)" fill={color} fillOpacity={0.88} stroke="#0a101c" strokeWidth={1.5} />}
                <text y={r + 11} textAnchor="middle" fontSize={9.5} fill="#cbd5e1" style={{ paintOrder: "stroke", stroke: "#0a101c", strokeWidth: 3 }}>{nd.asset_id}</text>
                <title>{`${nd.label} (${nd.asset_id})`}</title>
              </g>
            );
          })}
        </svg>
        {hover && (hoverNode || hoverEdge) && (
          <Tooltip x={hover.x} y={hover.y} W={W}>
            {hoverNode && <NodeTip n={hoverNode} t0={t0} />}
            {hoverEdge && <EdgeTip e={hoverEdge} a={byId.get(hoverEdge.source)} b={byId.get(hoverEdge.target)} />}
          </Tooltip>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <DomainLegend />
        <label className="no-print flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-400">
          <input type="checkbox" checked={showWithin} onChange={(e) => setWithin(e.target.checked)} /> show links within one domain
        </label>
      </div>
      <p className="mt-1 text-[11px] text-slate-500">Layout is computed in the browser (force-directed) and carries no meaning of its own; distances are not scores. Solid blue lines link the two domains, dashed grey lines link evidence within one domain.</p>
    </div>
  );
}
