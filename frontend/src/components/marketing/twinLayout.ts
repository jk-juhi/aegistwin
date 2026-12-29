// Shared layout of the illustrative twin teaser (used by the 3D scene and the static SVG fallback).
// Positions mirror backend/src/aegistwin/sim/topology.py (x, z in metres) of the SIMULATED plant, scaled and centred.
export type P3 = [number, number, number];
export const S = 0.42;
const CX = 3;
const CZ = -9;
export const pos = (x: number, z: number, y = 0): P3 => [(x - CX) * S, y, (z - CZ) * S];

export interface MachineDef { id: string; at: [number, number]; size: P3; round?: boolean; hot?: boolean }
export const MACHINES: MachineDef[] = [
  { id: "CNC-01", at: [-14, -8], size: [1.5, 1.3, 1.3], hot: true },
  { id: "CNC-02", at: [-14, -2], size: [1.5, 1.3, 1.3] },
  { id: "PRESS-01", at: [-14, 5], size: [1.7, 1.9, 1.5] },
  { id: "CONV-01", at: [-3, -8], size: [2.6, 0.4, 0.8] },
  { id: "CONV-02", at: [-3, -2], size: [2.6, 0.4, 0.8] },
  { id: "ROBOT-01", at: [4, -8], size: [0.9, 1.7, 0.9], round: true },
  { id: "ROBOT-02", at: [4, -2], size: [0.9, 1.7, 0.9], round: true },
  { id: "ROBOT-03", at: [4, 5], size: [0.9, 1.7, 0.9], round: true },
  { id: "PUMP-01", at: [12, -8], size: [1.2, 0.8, 0.9], round: true },
  { id: "COMP-01", at: [12, -1], size: [1.2, 1.5, 1.2], round: true },
  { id: "OVEN-01", at: [12, 6], size: [1.9, 1.2, 1.5] },
  { id: "PACK-01", at: [4, 12], size: [1.6, 1.1, 1.3] },
];
export const PLCS = [{ id: "PLC-01", at: [-10, -12] }, { id: "PLC-02", at: [0, -12] }, { id: "PLC-03", at: [10, -12] }] as const;
export const NET = [{ id: "SW", at: [0, -16] }, { id: "FW", at: [0, -20] }, { id: "GW", at: [6, -20] }] as const;
export const CLOUD = [{ id: "C1", at: [14, -26] }, { id: "C2", at: [8, -29] }, { id: "C3", at: [20, -29] }] as const;
export const PLC_Y = 2.6;
export const NET_Y = 2.6;
export const CLOUD_Y = 4.6;

export const CONTROLS: [string, string[]][] = [
  ["PLC-01", ["CNC-01", "CNC-02", "PRESS-01"]],
  ["PLC-02", ["CONV-01", "CONV-02", "ROBOT-01", "ROBOT-02", "ROBOT-03"]],
  ["PLC-03", ["PUMP-01", "COMP-01", "OVEN-01", "PACK-01"]],
];

export const machineTop = (id: string): P3 => {
  const m = MACHINES.find((x) => x.id === id)!;
  return pos(m.at[0], m.at[1], m.size[1] + 0.05);
};
export const plcPos = (id: string): P3 => {
  const p = PLCS.find((x) => x.id === id)!;
  return pos(p.at[0], p.at[1], PLC_Y);
};
export const netPos = (i: number): P3 => pos(NET[i].at[0], NET[i].at[1], NET_Y);
export const cloudPos = (i: number): P3 => pos(CLOUD[i].at[0], CLOUD[i].at[1], CLOUD_Y);

export type LinkKind = "ops" | "sec" | "hot";
export interface Link { a: P3; b: P3; kind: LinkKind }
export const LINKS: Link[] = (() => {
  const l: Link[] = [];
  for (const [plc, ms] of CONTROLS) for (const m of ms) l.push({ a: machineTop(m), b: plcPos(plc), kind: plc === "PLC-01" && m === "CNC-01" ? "hot" : "ops" });
  for (const p of PLCS) l.push({ a: plcPos(p.id), b: netPos(0), kind: "sec" });
  l.push({ a: netPos(0), b: netPos(1), kind: "sec" }, { a: netPos(1), b: netPos(2), kind: "sec" }, { a: netPos(2), b: cloudPos(0), kind: "sec" }, { a: cloudPos(0), b: cloudPos(1), kind: "sec" }, { a: cloudPos(0), b: cloudPos(2), kind: "sec" });
  return l;
})();
