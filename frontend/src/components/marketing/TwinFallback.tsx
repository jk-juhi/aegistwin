// Static / CSS-animated isometric drawing of the illustrative twin. Used while the 3D scene loads and whenever WebGL is unavailable or
// the visitor prefers reduced motion. Pure SVG, no client JS required.
import { CLOUD, CONTROLS, LINKS, MACHINES, NET, PLCS, cloudPos, netPos, plcPos, pos, type P3 } from "./twinLayout";

const C30 = 0.866;
const iso = ([x, y, z]: P3): [number, number] => [(x - z) * C30, (x + z) * 0.5 - y];

const f = (n: number) => n.toFixed(2);
const poly = (pts: [number, number][]) => pts.map(([x, y]) => `${f(x)},${f(y)}`).join(" ");

function box(cx: number, cz: number, w: number, h: number, d: number): { top: string; left: string; right: string } {
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  const p = (x: number, y: number, z: number) => iso([x, y, z]);
  return {
    top: poly([p(x0, h, z0), p(x1, h, z0), p(x1, h, z1), p(x0, h, z1)]),
    left: poly([p(x0, h, z1), p(x1, h, z1), p(x1, 0, z1), p(x0, 0, z1)]),   // +z face
    right: poly([p(x1, h, z1), p(x1, h, z0), p(x1, 0, z0), p(x1, 0, z1)]),  // +x face
  };
}

// bounding box of everything drawn (computed once from the same data, so the drawing is always centred)
const VB = (() => {
  const pts: [number, number][] = [];
  for (const m of MACHINES) { const [x, , z] = pos(m.at[0], m.at[1]); for (const dx of [-1, 1]) for (const dz of [-1, 1]) for (const y of [0, m.size[1]]) pts.push(iso([x + dx * m.size[0] / 2, y, z + dz * m.size[2] / 2])); }
  for (const l of LINKS) { pts.push(iso(l.a), iso(l.b)); }
  for (let i = 0; i < CLOUD.length; i++) pts.push(iso(cloudPos(i)));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const pad = 0.9;
  const x = Math.min(...xs) - pad, y = Math.min(...ys) - pad;
  return { x, y, w: Math.max(...xs) - x + pad, h: Math.max(...ys) - y + pad };
})();

const CSS = `
.twd-pulse{transform-box:fill-box;transform-origin:center}
@media (prefers-reduced-motion:no-preference){
  .twd-flow{animation:twd-flow 1.8s linear infinite}
  .twd-hot{animation:twd-hot 1.4s ease-in-out infinite}
  .twd-ring{animation:twd-ring 2.4s ease-out infinite}
}
@keyframes twd-flow{to{stroke-dashoffset:-1.2}}
@keyframes twd-hot{0%,100%{opacity:1}50%{opacity:.45}}
@keyframes twd-ring{0%{transform:scale(1);opacity:.7}100%{transform:scale(2.4);opacity:0}}
`;

export function TwinFallback({ className }: { className?: string }) {
  const sorted = [...MACHINES].sort((a, b) => (a.at[0] + a.at[1]) - (b.at[0] + b.at[1]));
  const hot = MACHINES.find((m) => m.hot)!;
  const [hx, , hz] = pos(hot.at[0], hot.at[1]);
  const [hrx, hry] = iso([hx, 0, hz]);
  // floor grid
  const grid: [[number, number], [number, number]][] = [];
  for (let g = -9; g <= 9; g += 1.5) {
    grid.push([iso([g, 0, -4]), iso([g, 0, 9.5])]);
  }
  for (let g = -4; g <= 9.5; g += 1.5) grid.push([iso([-9, 0, g]), iso([6, 0, g])]);
  return (
    <svg viewBox={`${f(VB.x)} ${f(VB.y)} ${f(VB.w)} ${f(VB.h)}`} className={className} role="img" aria-label="Illustrative isometric drawing of the simulated plant: machines linked to controllers, an OT network and cloud services. One machine is highlighted in amber." preserveAspectRatio="xMidYMid meet">
      <style>{CSS}</style>
      <g stroke="#1b3358" strokeWidth="0.03" opacity="0.8">
        {grid.map(([a, b], i) => <line key={i} x1={f(a[0])} y1={f(a[1])} x2={f(b[0])} y2={f(b[1])} />)}
      </g>
      {/* links */}
      <g fill="none" strokeWidth="0.045" strokeLinecap="round">
        {LINKS.map((l, i) => {
          const a = iso(l.a), b = iso(l.b);
          const col = l.kind === "hot" ? "#f59e0b" : l.kind === "sec" ? "#a78bfa" : "#38bdf8";
          return <line key={i} x1={f(a[0])} y1={f(a[1])} x2={f(b[0])} y2={f(b[1])} stroke={col} opacity={l.kind === "ops" ? 0.35 : 0.8} strokeDasharray="0.12 0.1" className={l.kind === "hot" ? "twd-flow twd-hot" : "twd-flow"} />;
        })}
      </g>
      {/* correlation ring on the highlighted machine */}
      <ellipse cx={f(hrx)} cy={f(hry)} rx="1.05" ry="0.6" fill="none" stroke="#f59e0b" strokeWidth="0.05" className="twd-ring twd-pulse" />
      {/* machines */}
      {sorted.map((m) => {
        const [x, , z] = pos(m.at[0], m.at[1]);
        const edge = m.hot ? "#f59e0b" : "#38bdf8";
        if (m.round) {
          const r = m.size[0] / 2, h = m.size[1];
          const [cx, cy] = iso([x, 0, z]);
          const rx = r * 1.2247, ry = r * 0.7071;
          return (
            <g key={m.id} stroke={edge} strokeWidth="0.035" strokeOpacity="0.8">
              <path d={`M${f(cx - rx)},${f(cy - h)} L${f(cx - rx)},${f(cy)} A${f(rx)},${f(ry)} 0 0 0 ${f(cx + rx)},${f(cy)} L${f(cx + rx)},${f(cy - h)} Z`} fill="#101c33" />
              <ellipse cx={f(cx)} cy={f(cy - h)} rx={f(rx)} ry={f(ry)} fill="#1a2b4a" />
            </g>
          );
        }
        const b = box(x, z, m.size[0], m.size[1], m.size[2]);
        return (
          <g key={m.id} stroke={edge} strokeWidth="0.035" strokeOpacity={m.hot ? 1 : 0.8} strokeLinejoin="round">
            <polygon points={b.left} fill="#0f1a2f" />
            <polygon points={b.right} fill="#0b1426" />
            <polygon points={b.top} fill={m.hot ? "#3b2a0e" : "#1a2b4a"} className={m.hot ? "twd-hot" : undefined} />
          </g>
        );
      })}
      {/* PLCs (diamonds), switches, cloud */}
      <g stroke="#a78bfa" strokeWidth="0.04">
        {PLCS.map((p) => { const [cx, cy] = iso(plcPos(p.id)); return <polygon key={p.id} points={poly([[cx, cy - 0.3], [cx + 0.26, cy], [cx, cy + 0.3], [cx - 0.26, cy]])} fill="#5b4bb5" />; })}
        {NET.map((_, i) => { const [cx, cy] = iso(netPos(i)); return <rect key={i} x={f(cx - 0.2)} y={f(cy - 0.2)} width="0.4" height="0.4" rx="0.06" fill="#43379a" />; })}
      </g>
      <g stroke="#38bdf8" strokeWidth="0.04" fill="#0e1a30" strokeDasharray="0.1 0.07">
        {CLOUD.map((_, i) => { const [cx, cy] = iso(cloudPos(i)); return <circle key={i} cx={f(cx)} cy={f(cy)} r="0.3" />; })}
      </g>
      <title>Illustrative plant drawing</title>
      {/* keep controls referenced so the data table stays the single source for the layout */}
      <desc>{`${MACHINES.length} machines, ${CONTROLS.length} controllers, ${NET.length} network nodes, ${CLOUD.length} cloud services (simulated).`}</desc>
    </svg>
  );
}
