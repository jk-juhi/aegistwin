"use client";
// 2D SVG floor plan driven by the same derived state as the 3D scene (used when WebGL is unavailable, on context loss, or on request).
import { useMemo } from "react";
import { INCIDENT_COLOR, PAD, SECURITY_COLOR, SHAPE_INFO, TONE_COLOR, TONE_LABEL, heatCss, isMachine, planLayout, relOf, shapeOf, type Layers, type Shape, type TwinAsset, type TwinLink, type TwinState } from "./model";

const LAYER_TITLE: Record<string, string> = { "OT-Control": "OT CONTROL LAYER", "OT-Network": "OT / IT NETWORK LAYER", Cloud: "CLOUD LAYER" };

function ItGlyph({ shape, color }: { shape: Shape; color: string }) {
  switch (shape) {
    case "plc":
      return <rect x={-1.1} y={-0.7} width={2.2} height={1.4} rx={0.2} fill="#0b1424" stroke={color} strokeWidth={0.18} />;
    case "switch":
      return <rect x={-1.5} y={-0.45} width={3} height={0.9} rx={0.15} fill="#0b1424" stroke={color} strokeWidth={0.18} />;
    case "firewall":
      return <path d="M-1.1,-0.8 h2.2 v1.6 h-2.2z M-1.1,0 h2.2 M0,-0.8 v0.8 M-0.55,0 v0.8 M0.55,0 v0.8" fill="#0b1424" stroke={color} strokeWidth={0.18} />;
    case "gateway":
      return <polygon points="-1.1,0 -0.55,-0.95 0.55,-0.95 1.1,0 0.55,0.95 -0.55,0.95" fill="#0b1424" stroke={color} strokeWidth={0.18} />;
    case "hmi":
      return <path d="M-1.1,-0.8 h2.2 v1.2 h-2.2z M-0.5,0.4 v0.5 h1 v-0.5" fill="#0b1424" stroke={color} strokeWidth={0.18} />;
    case "historian":
    case "cloud_db":
      return <path d="M-0.9,-0.8 a0.9,0.3 0 1 0 1.8,0 a0.9,0.3 0 1 0 -1.8,0 v1.6 a0.9,0.3 0 0 0 1.8,0 v-1.6" fill="#0b1424" stroke={color} strokeWidth={0.18} />;
    case "cloud_ml":
      return <polygon points="0,-1 0.95,-0.3 0.6,0.85 -0.6,0.85 -0.95,-0.3" fill="#0b1424" stroke={color} strokeWidth={0.18} />;
    default:
      return <path d="M-1.3,0.5 a0.8,0.8 0 0 1 0.2,-1.5 a1.1,1.1 0 0 1 2.1,-0.2 a0.9,0.9 0 0 1 0.6,1.7z" fill="#0b1424" stroke={color} strokeWidth={0.18} />;
  }
}

export function TwinFallback(p: {
  assets: TwinAsset[];
  links: TwinLink[];
  state: TwinState;
  selected: string | null;
  layers: Layers;
  reduced: boolean;
  onSelect: (id: string | null) => void;
  onHover: (id: string | null) => void;
}) {
  const { assets, links, state, selected, layers, reduced } = p;
  const plan = useMemo(() => planLayout(assets), [assets]);
  const byId = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);
  const box = useMemo(() => {
    const xs = assets.map((a) => a.pos[0]), zs = assets.map((a) => a.pos[1]);
    const m = 4.2;
    return { x: Math.min(...xs) - m - 2, y: Math.min(...zs) - m, w: Math.max(...xs) - Math.min(...xs) + 2 * m + 8, h: Math.max(...zs) - Math.min(...zs) + 2 * m + 4 };
  }, [assets]);

  const edge = (l: TwinLink, i: number) => {
    const A = byId.get(l.source), B = byId.get(l.target);
    if (!A || !B) return null;
    const rel = relOf(l.relation);
    if (rel.physical ? !layers.operations : !layers.network) return null;
    const mark = state.marks.get(i);
    const hi = layers.security && mark === "path";
    const near = layers.security && mark === "near";
    const [x1, z1] = A.pos, [x2, z2] = B.pos;
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz) || 1;
    const bend = rel.physical ? Math.min(7, len * 0.16) : 0;
    const cx = (x1 + x2) / 2 - (dz / len) * bend, cz = (z1 + z2) / 2 + (dx / len) * bend;
    const d = `M${x1},${z1} Q${cx},${cz} ${x2},${z2}`;
    const opacity = mark === "dim" ? 0.12 : hi || mark === "sel" ? 1 : near ? 0.85 : rel.physical ? 0.6 : 0.5;
    return (
      <path
        key={`${l.source}-${l.target}-${i}`} d={d} fill="none" stroke={hi ? SECURITY_COLOR : near ? "#c4b5fd" : rel.color} strokeOpacity={opacity}
        strokeWidth={(rel.width * 0.11) * (hi ? 2 : mark === "sel" ? 1.5 : 1)} strokeDasharray={hi ? "0.9 0.5" : rel.dash ? `${rel.dash[0]} ${rel.dash[1]}` : undefined} strokeLinecap="round"
      >
        <title>{`${l.source} → ${l.target}: ${rel.label}`}</title>
        {hi && !reduced && <animate attributeName="stroke-dashoffset" from="0" to="-2.8" dur="1.2s" repeatCount="indefinite" />}
      </path>
    );
  };

  return (
    <svg viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} className="h-full w-full" role="group" aria-label="2D floor plan of the simulated plant" onClick={() => p.onSelect(null)}>
      <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="#080d18" />
      {/* zone tiles */}
      {plan.zones.map((z) => (
        <g key={z.zone}>
          {z.pads.map((pd) => (
            <rect key={pd.id} x={pd.x - PAD + 0.06} y={pd.z - PAD + 0.06} width={PAD * 2 - 0.12} height={PAD * 2 - 0.12} rx={0.3} fill={z.color} fillOpacity={0.1} stroke={z.color} strokeOpacity={0.5} strokeWidth={0.08} />
          ))}
          {layers.labels && <text x={z.label.x - z.label.w / 2 + 0.2} y={z.label.z + 0.3} fontSize={0.95} fontWeight={700} letterSpacing={0.12} fill={z.color} fillOpacity={0.85}>{z.zone.toUpperCase()}</text>}
        </g>
      ))}
      {plan.plates.map((pl) => (
        <g key={pl.zone}>
          <rect x={pl.minX} y={pl.minZ} width={pl.maxX - pl.minX} height={pl.maxZ - pl.minZ} rx={0.4} fill={pl.color} fillOpacity={0.05} stroke={pl.color} strokeOpacity={0.45} strokeWidth={0.07} strokeDasharray="0.6 0.4" />
          {layers.labels && <text x={pl.maxX + 0.6} y={(pl.minZ + pl.maxZ) / 2 + 0.3} fontSize={0.8} fontWeight={700} letterSpacing={0.1} fill={pl.color} fillOpacity={0.85}>{LAYER_TITLE[pl.zone] ?? pl.zone.toUpperCase()}</text>}
        </g>
      ))}
      <g>{links.map(edge)}</g>
      {/* assets */}
      {assets.map((a) => {
        const v = state.vis.get(a.id);
        const m = isMachine(a);
        const tone = v?.tone ?? "offline";
        const color = m ? TONE_COLOR[tone] : SHAPE_INFO[shapeOf(a)].color;
        const sel = selected === a.id;
        const sec = layers.security ? v?.sec ?? 0 : 0;
        const heat = layers.heat && m ? heatCss(v?.heat ?? 0) : null;
        const [x, z] = a.pos;
        const label = `${a.id} ${a.name}${m ? `, ${TONE_LABEL[tone].toLowerCase()}` : ""}${sec >= 0.05 ? `, security level ${Math.round(sec * 100)} percent` : ""}${v?.incident ? ", affected by an open incident" : ""}`;
        return (
          <g
            key={a.id} transform={`translate(${x} ${z})`} role="button" tabIndex={0} aria-label={label} aria-pressed={sel} className="cursor-pointer outline-none focus-visible:[&_.focus-ring]:opacity-100"
            onClick={(e) => { e.stopPropagation(); p.onSelect(a.id); }} onPointerEnter={() => p.onHover(a.id)} onPointerLeave={() => p.onHover(null)} onFocus={() => p.onHover(a.id)} onBlur={() => p.onHover(null)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); p.onSelect(a.id); } }}
          >
            {m && v?.tone === "alarm" && (
              <circle r={2.9} fill={TONE_COLOR.alarm} fillOpacity={0.18} stroke={TONE_COLOR.alarm} strokeOpacity={0.7} strokeWidth={0.12}>
                {!reduced && <animate attributeName="r" values="2.6;3.5;2.6" dur="1.4s" repeatCount="indefinite" />}
                {!reduced && <animate attributeName="fill-opacity" values="0.3;0.05;0.3" dur="1.4s" repeatCount="indefinite" />}
              </circle>
            )}
            {sec >= 0.02 && <circle r={m ? 3.2 : 2} fill="none" stroke={SECURITY_COLOR} strokeWidth={0.22} strokeOpacity={0.35 + 0.6 * sec} />}
            {sel && <circle r={m ? 3.7 : 2.5} fill="none" stroke="#f8fafc" strokeWidth={0.15} strokeDasharray="0.5 0.35" />}
            <circle className="focus-ring opacity-0" r={m ? 3.9 : 2.7} fill="none" stroke="#38bdf8" strokeWidth={0.2} />
            {m ? (
              <>
                <rect x={-2.1} y={-1.5} width={4.2} height={3} rx={0.4} fill={heat ?? color} fillOpacity={tone === "idle" || tone === "offline" ? 0.28 : 0.55} stroke={color} strokeWidth={0.2} strokeDasharray={tone === "warming" ? "0.5 0.3" : undefined} />
                <text y={0.35} textAnchor="middle" fontSize={0.95} fontWeight={700} fill="#f1f5f9" style={{ pointerEvents: "none" }}>{a.id.split("-")[0]}</text>
              </>
            ) : (
              <ItGlyph shape={shapeOf(a)} color={color} />
            )}
            {layers.labels && <text y={m ? 2.55 : 1.9} textAnchor="middle" fontSize={m ? 0.8 : 0.7} fontFamily="ui-monospace, monospace" fill="#cbd5e1" style={{ pointerEvents: "none" }}>{a.id}</text>}
            {v?.incident && <polygon points="-0.45,-3.6 0.45,-3.6 0,-2.8" fill={INCIDENT_COLOR} transform={m ? "" : "translate(0 1.2)"} />}
          </g>
        );
      })}
    </svg>
  );
}
