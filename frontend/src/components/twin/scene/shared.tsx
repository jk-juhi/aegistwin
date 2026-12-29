"use client";
// Shared materials, tiny primitive helpers and the animation state used by all machine models.
import { createContext, useContext, useEffect, useMemo, type MutableRefObject, type ReactNode } from "react";
import * as THREE from "three";

export type V3 = [number, number, number];

export interface Anim {
  /** smoothed rpm / rated rpm (0 when stopped) */
  speed: number;
  /** smoothed vibration / rated */
  vib: number;
  /** smoothed thermal ratio (1 = rated rise) */
  heat: number;
  /** smoothed pressure / rated */
  pres: number;
  /** integral of speed over time: drives every periodic motion so speed changes never cause jumps */
  phase: number;
  /** wall-clock seconds (for blinking lamps) */
  t: number;
  /** 0..1 smoothed alarm amount */
  alarm: number;
}
export const newAnim = (): Anim => ({ speed: 0, vib: 0, heat: 1, pres: 1, phase: Math.random() * 6, t: 0, alarm: 0 });
export type AnimRef = MutableRefObject<Anim>;

export interface Shared {
  steel: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  carton: THREE.MeshStandardMaterial;
  screen: THREE.MeshBasicMaterial;
  white: THREE.MeshStandardMaterial;
  shadowTex: THREE.CanvasTexture;
  blob: THREE.MeshBasicMaterial;
}

function makeShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  if (g) {
    const grd = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    grd.addColorStop(0, "rgba(0,0,0,0.55)");
    grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const Ctx = createContext<Shared | null>(null);
export const useShared = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error("useShared outside <SharedProvider>");
  return s;
};

export function SharedProvider({ children }: { children: ReactNode }) {
  const shared = useMemo<Shared>(() => {
    const shadowTex = makeShadowTexture();
    return {
      steel: new THREE.MeshStandardMaterial({ color: "#8b99ad", roughness: 0.45, metalness: 0.55 }),
      dark: new THREE.MeshStandardMaterial({ color: "#1f2a3d", roughness: 0.6, metalness: 0.35 }),
      rubber: new THREE.MeshStandardMaterial({ color: "#0f172a", roughness: 0.9, metalness: 0 }),
      glass: new THREE.MeshStandardMaterial({ color: "#7dd3fc", roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false }),
      carton: new THREE.MeshStandardMaterial({ color: "#b98f58", roughness: 0.85, metalness: 0 }),
      screen: new THREE.MeshBasicMaterial({ color: "#38bdf8" }),
      white: new THREE.MeshStandardMaterial({ color: "#e2e8f0", roughness: 0.5, metalness: 0.1 }),
      shadowTex,
      blob: new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
    };
  }, []);
  useEffect(
    () => () => {
      Object.values(shared).forEach((v) => (v as { dispose?: () => void }).dispose?.());
    },
    [shared],
  );
  return <Ctx.Provider value={shared}>{children}</Ctx.Provider>;
}

// ---- primitive helpers (geometry is created and disposed by R3F with the mesh)
export function Box({ p = [0, 0, 0], s, m, r }: { p?: V3; s: V3; m: THREE.Material; r?: V3 }) {
  return (
    <mesh position={p} rotation={r} material={m}>
      <boxGeometry args={s} />
    </mesh>
  );
}
export function Cyl({ p = [0, 0, 0], r, h, m, rot, seg = 16, rt }: { p?: V3; r: number; h: number; m: THREE.Material; rot?: V3; seg?: number; rt?: number }) {
  return (
    <mesh position={p} rotation={rot} material={m}>
      <cylinderGeometry args={[rt ?? r, r, h, seg]} />
    </mesh>
  );
}
/** Stack-light lamp on a pole; its material is tinted by the asset's status colour. */
export function Beacon({ p, h = 0.7, lamp, steel }: { p: V3; h?: number; lamp: THREE.Material; steel: THREE.Material }) {
  return (
    <group position={p}>
      <Cyl p={[0, h / 2, 0]} r={0.04} h={h} m={steel} seg={8} />
      <mesh position={[0, h + 0.14, 0]} material={lamp}>
        <cylinderGeometry args={[0.13, 0.13, 0.28, 12]} />
      </mesh>
    </group>
  );
}
export const TAU = Math.PI * 2;
