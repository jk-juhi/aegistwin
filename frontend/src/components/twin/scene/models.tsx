"use client";
// Low-poly machine models built only from primitives. Every model takes the asset's tinted `body` material and `lamp` (status) material and a shared
// `anim` ref that the owning AssetNode updates every frame; each model has a single useFrame that moves its parts from that ref.
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type ReactElement } from "react";
import * as THREE from "three";
import { Beacon, Box, Cyl, TAU, useShared, type AnimRef } from "./shared";

export interface ModelProps { anim: AnimRef; body: THREE.Material; lamp: THREE.Material; id: string }

function makeBeltTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 16;
  const g = c.getContext("2d");
  if (g) {
    g.fillStyle = "#18212f";
    g.fillRect(0, 0, 64, 16);
    g.fillStyle = "#2b3a52";
    for (let i = 0; i < 4; i++) g.fillRect(i * 16 + 2, 0, 5, 16);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
/** A belt material with its own scrolling texture (so two conveyors never move in lock-step). */
function useBelt(length: number) {
  const { tex, mat } = useMemo(() => {
    const tex = makeBeltTexture();
    tex.repeat.set(length / 0.5, 1);
    return { tex, mat: new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0 }) };
  }, [length]);
  useEffect(
    () => () => {
      tex.dispose();
      mat.dispose();
    },
    [tex, mat],
  );
  return { tex, mat };
}

// ------------------------------------------------------------------------------------------------ CNC
export function Cnc({ anim, body, lamp }: ModelProps) {
  const S = useShared();
  const spindle = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  useFrame(() => {
    const a = anim.current;
    if (spindle.current) spindle.current.rotation.y = a.phase * 14;
    if (head.current) {
      head.current.position.x = Math.sin(a.phase * 0.8) * 0.55;
      head.current.position.z = Math.sin(a.phase * 0.55 + 1) * 0.25;
    }
  });
  return (
    <group>
      <Box p={[0, 0.45, 0]} s={[3.2, 0.9, 2.6]} m={body} />
      {/* enclosure: back, sides, roof, glass front */}
      <Box p={[0, 1.65, -1.12]} s={[3.0, 1.5, 0.16]} m={body} />
      <Box p={[-1.42, 1.65, 0]} s={[0.16, 1.5, 2.4]} m={body} />
      <Box p={[1.42, 1.65, 0]} s={[0.16, 1.5, 2.4]} m={body} />
      <Box p={[0, 2.46, 0]} s={[3.0, 0.14, 2.4]} m={body} />
      <Box p={[0, 1.65, 1.2]} s={[2.7, 1.3, 0.05]} m={S.glass} />
      {/* table + part */}
      <Box p={[0, 1.0, 0.1]} s={[2.2, 0.16, 1.5]} m={S.steel} />
      <Box p={[0.2, 1.28, 0.1]} s={[0.7, 0.4, 0.7]} m={S.white} />
      {/* moving spindle head */}
      <group ref={head} position={[0, 2.1, 0]}>
        <Box p={[0, 0, 0]} s={[0.8, 0.5, 0.8]} m={S.dark} />
        <group ref={spindle} position={[0, -0.5, 0]}>
          <Cyl r={0.13} h={0.55} m={S.steel} seg={10} />
          <Box p={[0.1, -0.3, 0]} s={[0.04, 0.2, 0.26]} m={S.steel} />
        </group>
      </group>
      {/* control panel */}
      <Box p={[1.95, 1.25, 0.9]} s={[0.12, 0.9, 0.7]} m={S.dark} r={[0, -0.5, 0]} />
      <mesh position={[1.88, 1.4, 0.95]} rotation={[0, -0.5, 0]} material={S.screen}>
        <planeGeometry args={[0.5, 0.4]} />
      </mesh>
      <Beacon p={[-1.3, 2.53, -0.9]} lamp={lamp} steel={S.steel} />
    </group>
  );
}

// ------------------------------------------------------------------------------------------------ press
export function Press({ anim, body, lamp }: ModelProps) {
  const S = useShared();
  const platen = useRef<THREE.Group>(null);
  const ram = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const a = anim.current;
    const y = 1.35 + 0.55 * (0.5 + 0.5 * Math.sin(a.phase * 1.4));
    if (platen.current) platen.current.position.y = y;
    if (ram.current) {
      const top = 2.95;
      const bottom = y + 0.18;
      ram.current.position.y = (top + bottom) / 2;
      ram.current.scale.y = Math.max(0.05, (top - bottom) / 1.0);
    }
  });
  return (
    <group>
      <Box p={[0, 0.18, 0]} s={[2.9, 0.36, 2.5]} m={S.dark} />
      <Box p={[0, 0.62, 0]} s={[2.3, 0.52, 1.8]} m={body} />
      <Box p={[0, 0.98, 0]} s={[1.5, 0.2, 1.05]} m={S.steel} />
      {([-1.15, 1.15] as number[]).flatMap((x) => ([-0.72, 0.72] as number[]).map((z) => <Cyl key={`${x}${z}`} p={[x, 1.85, z]} r={0.12} h={3.3} m={S.steel} seg={10} />))}
      <Box p={[0, 3.4, 0]} s={[2.9, 0.8, 2.1]} m={body} />
      <Cyl p={[0, 2.95, 0]} r={0.36} h={0.3} m={S.dark} />
      <mesh ref={ram} position={[0, 2.4, 0]} material={S.steel}>
        <cylinderGeometry args={[0.2, 0.2, 1, 12]} />
      </mesh>
      <group ref={platen} position={[0, 1.6, 0]}>
        <Box s={[2.2, 0.36, 1.5]} m={S.dark} />
        <Box p={[0, -0.28, 0]} s={[1.3, 0.2, 0.9]} m={S.steel} />
      </group>
      <Beacon p={[1.2, 3.8, -0.8]} lamp={lamp} steel={S.steel} h={0.5} />
    </group>
  );
}

// ------------------------------------------------------------------------------------------------ conveyor
const BELT_L = 5.2;
const BELT_V = 0.5; // m per phase unit
export function Conveyor({ anim, body, lamp }: ModelProps) {
  const S = useShared();
  const belt = useBelt(BELT_L);
  const r1 = useRef<THREE.Mesh>(null);
  const r2 = useRef<THREE.Mesh>(null);
  const cartons = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(() => {
    const a = anim.current;
    belt.tex.offset.x = -(a.phase * BELT_V) / 0.5;
    if (r1.current) r1.current.rotation.y = -a.phase * BELT_V / 0.18;
    if (r2.current) r2.current.rotation.y = -a.phase * BELT_V / 0.18;
    cartons.current.forEach((m, i) => {
      if (!m) return;
      const u = (((a.phase * BELT_V) / BELT_L + i / 3) % 1 + 1) % 1;
      m.position.x = (u - 0.5) * (BELT_L - 0.6);
    });
  });
  return (
    <group>
      <Box p={[0, 0.9, 0.74]} s={[5.5, 0.26, 0.1]} m={body} />
      <Box p={[0, 0.9, -0.74]} s={[5.5, 0.26, 0.1]} m={body} />
      <mesh position={[0, 0.93, 0]} material={belt.mat}>
        <boxGeometry args={[BELT_L, 0.06, 1.35]} />
      </mesh>
      {([-2.7, 2.7] as number[]).map((x, i) => (
        <group key={x} position={[x, 0.9, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh ref={i === 0 ? r1 : r2} material={S.steel}>
            <cylinderGeometry args={[0.18, 0.18, 1.5, 12]} />
            <mesh position={[0.18, 0, 0]} material={S.dark}>
              <boxGeometry args={[0.04, 0.2, 1.52]} />
            </mesh>
          </mesh>
        </group>
      ))}
      {([-2.3, 2.3] as number[]).flatMap((x) => ([-0.62, 0.62] as number[]).map((z) => <Box key={`${x}${z}`} p={[x, 0.42, z]} s={[0.12, 0.84, 0.12]} m={S.dark} />))}
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(m) => { cartons.current[i] = m; }} position={[0, 1.2, 0]} material={S.carton}>
          <boxGeometry args={[0.62, 0.42, 0.62]} />
        </mesh>
      ))}
      <Box p={[-3.0, 0.5, 0]} s={[0.55, 0.7, 0.7]} m={body} />
      <Beacon p={[2.9, 0.25, 0.9]} lamp={lamp} steel={S.steel} h={0.7} />
    </group>
  );
}

// ------------------------------------------------------------------------------------------------ robot arm
export function Robot({ anim, body, lamp, id }: ModelProps) {
  const S = useShared();
  const turret = useRef<THREE.Group>(null);
  const shoulder = useRef<THREE.Group>(null);
  const elbow = useRef<THREE.Group>(null);
  const wrist = useRef<THREE.Group>(null);
  const tip = useRef<THREE.Mesh>(null);
  const seed = useMemo(() => (id.charCodeAt(id.length - 1) % 5) * 0.9, [id]);
  const welder = id === "ROBOT-01";
  const tipMat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#fde68a" }), []);
  useEffect(() => () => tipMat.dispose(), [tipMat]);
  useFrame(() => {
    const a = anim.current;
    const p = a.phase + seed;
    if (turret.current) turret.current.rotation.y = Math.sin(p * 0.8) * 0.95;
    if (shoulder.current) shoulder.current.rotation.z = 0.35 + 0.35 * Math.sin(p * 1.1 + 0.6);
    if (elbow.current) elbow.current.rotation.z = -1.05 + 0.45 * Math.sin(p * 1.7 + 1.2);
    if (wrist.current) wrist.current.rotation.y = p * 2.2;
    if (tip.current && welder) tip.current.visible = a.speed > 0.05 && Math.sin(a.t * 38) > -0.2;
  });
  return (
    <group>
      <Cyl p={[0, 0.2, 0]} r={0.85} h={0.4} m={S.dark} seg={20} />
      <group ref={turret} position={[0, 0.4, 0]}>
        <Cyl p={[0, 0.3, 0]} r={0.5} h={0.6} m={body} seg={16} />
        <Box p={[0, 0.85, 0]} s={[0.7, 0.55, 0.75]} m={body} />
        <group ref={shoulder} position={[0, 0.95, 0]}>
          <Cyl p={[0, 0, 0]} r={0.3} h={0.8} m={S.dark} rot={[Math.PI / 2, 0, 0]} seg={14} />
          <Box p={[0, 0.85, 0]} s={[0.36, 1.7, 0.42]} m={body} />
          <group ref={elbow} position={[0, 1.65, 0]}>
            <Cyl r={0.26} h={0.7} m={S.dark} rot={[Math.PI / 2, 0, 0]} seg={14} />
            <Box p={[0, 0.62, 0]} s={[0.28, 1.25, 0.32]} m={body} />
            <group position={[0, 1.3, 0]}>
              <Cyl r={0.17} h={0.4} m={S.dark} rot={[Math.PI / 2, 0, 0]} seg={10} />
              <group ref={wrist} position={[0, 0.2, 0]}>
                <Cyl p={[0, 0.1, 0]} r={0.12} h={0.2} m={S.steel} seg={10} />
                {welder ? (
                  <>
                    <Cyl p={[0, 0.38, 0]} r={0.05} h={0.4} m={S.steel} seg={8} />
                    <mesh ref={tip} position={[0, 0.62, 0]} material={tipMat}>
                      <sphereGeometry args={[0.1, 8, 6]} />
                    </mesh>
                  </>
                ) : (
                  <>
                    <Box p={[-0.1, 0.32, 0]} s={[0.05, 0.3, 0.22]} m={S.steel} />
                    <Box p={[0.1, 0.32, 0]} s={[0.05, 0.3, 0.22]} m={S.steel} />
                  </>
                )}
              </group>
            </group>
          </group>
        </group>
      </group>
      {id === "ROBOT-03" && (
        <group position={[1.7, 0, 1.1]}>
          <Box p={[0, 0.1, 0]} s={[1.3, 0.16, 1.3]} m={S.dark} />
          {([[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]] as [number, number][]).map(([x, z], i) => (
            <Box key={i} p={[x, 0.38, z]} s={[0.55, 0.4, 0.55]} m={S.carton} />
          ))}
          <Box p={[0, 0.78, 0]} s={[0.55, 0.4, 0.55]} m={S.carton} />
        </group>
      )}
      <Beacon p={[-0.9, 0.4, 0.8]} lamp={lamp} steel={S.steel} h={0.55} />
    </group>
  );
}

// ------------------------------------------------------------------------------------------------ oven
export function Oven({ anim, body, lamp }: ModelProps) {
  const S = useShared();
  const win = useMemo(() => new THREE.MeshBasicMaterial({ color: "#7c2d12" }), []);
  const glow = useRef(new THREE.Color());
  useEffect(() => () => win.dispose(), [win]);
  useFrame(() => {
    const a = anim.current;
    // cold = deep brown, at rated rise = orange, above = towards yellow-white; flickers slightly with the motion phase
    const h = Math.min(2.2, Math.max(0, a.heat));
    const f = 0.9 + 0.1 * Math.sin(a.phase * 7);
    glow.current.setRGB(0.28 + 0.5 * Math.min(1, h / 1.2), 0.07 + 0.25 * Math.min(1, h / 2.0), 0.02 + 0.06 * (h / 2.2), THREE.SRGBColorSpace).multiplyScalar(f);
    win.color.copy(glow.current);
  });
  return (
    <group>
      <Box p={[0, 0.1, 0]} s={[3.6, 0.2, 2.8]} m={S.dark} />
      <Box p={[0, 1.35, 0]} s={[3.3, 2.3, 2.6]} m={body} />
      <Box p={[0, 1.35, 1.32]} s={[2.1, 1.5, 0.08]} m={S.dark} />
      <mesh position={[0, 1.45, 1.38]} material={win}>
        <planeGeometry args={[1.5, 0.8]} />
      </mesh>
      <Box p={[-1.9, 0.75, 0]} s={[0.8, 0.3, 1.0]} m={S.dark} />
      <Box p={[1.9, 0.75, 0]} s={[0.8, 0.3, 1.0]} m={S.dark} />
      <Cyl p={[-1.0, 2.95, -0.7]} r={0.24} h={0.9} m={S.steel} seg={12} />
      <Cyl p={[-1.0, 3.45, -0.7]} r={0.3} h={0.1} m={S.dark} seg={12} />
      <Box p={[1.0, 2.55, 0.3]} s={[0.9, 0.12, 0.7]} m={S.dark} />
      <Box p={[1.68, 1.8, 1.0]} s={[0.05, 0.5, 0.45]} m={S.dark} />
      <Beacon p={[1.4, 2.5, -1.0]} lamp={lamp} steel={S.steel} h={0.45} />
    </group>
  );
}

// ------------------------------------------------------------------------------------------------ compressor
export function Compressor({ anim, body, lamp }: ModelProps) {
  const S = useShared();
  const fan = useRef<THREE.Group>(null);
  const needle = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const a = anim.current;
    if (fan.current) fan.current.rotation.x = a.phase * 16;
    if (needle.current) needle.current.rotation.z = 1.9 - Math.min(2, Math.max(0, a.pres)) * 1.9;
  });
  return (
    <group>
      <Box p={[-0.95, 0.25, 0]} s={[0.35, 0.5, 1.3]} m={S.dark} />
      <Box p={[0.95, 0.25, 0]} s={[0.35, 0.5, 1.3]} m={S.dark} />
      <mesh position={[0, 0.98, 0]} rotation={[0, 0, Math.PI / 2]} material={body}>
        <capsuleGeometry args={[0.72, 2.0, 6, 16]} />
      </mesh>
      <Cyl p={[-0.7, 2.02, 0]} r={0.34} h={1.1} m={S.dark} rot={[0, 0, Math.PI / 2]} seg={14} />
      <Box p={[0.65, 2.0, 0]} s={[0.8, 0.7, 0.6]} m={S.steel} />
      <group ref={fan} position={[-1.34, 2.02, 0]}>
        {[0, 1, 2, 3].map((i) => (
          <Box key={i} p={[0, 0.17 * Math.cos((i * TAU) / 4), 0.17 * Math.sin((i * TAU) / 4)]} s={[0.04, 0.32 * Math.abs(Math.cos((i * TAU) / 4)) + 0.05, 0.32 * Math.abs(Math.sin((i * TAU) / 4)) + 0.05]} m={S.steel} />
        ))}
      </group>
      <Cyl p={[0.2, 1.55, 0]} r={0.07} h={0.6} m={S.steel} seg={8} />
      {/* pressure gauge */}
      <group position={[0.8, 1.05, 0.73]}>
        <Cyl r={0.24} h={0.08} m={S.white} rot={[Math.PI / 2, 0, 0]} seg={16} />
        <mesh ref={needle} position={[0, 0, 0.06]} material={S.rubber}>
          <boxGeometry args={[0.025, 0.2, 0.02]} />
        </mesh>
      </group>
      <Beacon p={[1.45, 0.5, 0.7]} lamp={lamp} steel={S.steel} h={0.55} />
    </group>
  );
}

// ------------------------------------------------------------------------------------------------ packaging
const PK_L = 3.0;
export function Packaging({ anim, body, lamp }: ModelProps) {
  const S = useShared();
  const belt = useBelt(PK_L);
  const sealer = useRef<THREE.Mesh>(null);
  const cartons = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(() => {
    const a = anim.current;
    belt.tex.offset.x = -(a.phase * 0.45) / 0.5;
    if (sealer.current) sealer.current.position.y = 1.55 + 0.22 * Math.sin(a.phase * 2.4);
    cartons.current.forEach((m, i) => {
      if (!m) return;
      const u = (((a.phase * 0.45) / PK_L + i / 3) % 1 + 1) % 1;
      m.position.x = (u - 0.5) * (PK_L - 0.4);
    });
  });
  return (
    <group>
      <Box p={[0.5, 1.05, -0.65]} s={[2.3, 1.9, 1.5]} m={body} />
      <Box p={[0.5, 2.1, -0.65]} s={[1.6, 0.3, 1.2]} m={S.dark} />
      <Box p={[0.5, 1.2, 0.12]} s={[1.9, 0.9, 0.05]} m={S.glass} />
      <mesh ref={sealer} position={[0.5, 1.55, 0.0]} material={S.steel}>
        <boxGeometry args={[0.8, 0.28, 0.6]} />
      </mesh>
      <mesh position={[0, 0.7, 0.95]} material={belt.mat}>
        <boxGeometry args={[PK_L, 0.07, 0.85]} />
      </mesh>
      <Box p={[0, 0.65, 1.4]} s={[PK_L, 0.12, 0.08]} m={body} />
      <Box p={[0, 0.65, 0.5]} s={[PK_L, 0.12, 0.08]} m={body} />
      {([-1.3, 1.3] as number[]).flatMap((x) => ([0.55, 1.35] as number[]).map((z) => <Box key={`${x}${z}`} p={[x, 0.32, z]} s={[0.1, 0.64, 0.1]} m={S.dark} />))}
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(m) => { cartons.current[i] = m; }} position={[0, 0.98, 0.95]} material={S.carton}>
          <boxGeometry args={[0.5, 0.42, 0.5]} />
        </mesh>
      ))}
      <Beacon p={[-0.45, 2.25, -1.2]} lamp={lamp} steel={S.steel} h={0.45} />
    </group>
  );
}

// ------------------------------------------------------------------------------------------------ pump
export function Pump({ anim, body, lamp }: ModelProps) {
  const S = useShared();
  const shaft = useRef<THREE.Mesh>(null);
  const impeller = useRef<THREE.Group>(null);
  useFrame(() => {
    const a = anim.current;
    if (shaft.current) shaft.current.rotation.x = a.phase * 14;
    if (impeller.current) impeller.current.rotation.x = a.phase * 14;
  });
  return (
    <group>
      <Box p={[0, 0.09, 0]} s={[2.5, 0.18, 1.5]} m={S.dark} />
      <Cyl p={[-0.65, 0.7, 0]} r={0.46} h={1.25} m={body} rot={[0, 0, Math.PI / 2]} seg={16} />
      {[-1.05, -0.85, -0.65, -0.45, -0.25].map((x) => (
        <Cyl key={x} p={[x, 0.7, 0]} r={0.52} h={0.04} m={S.dark} rot={[0, 0, Math.PI / 2]} seg={16} />
      ))}
      <mesh ref={shaft} position={[0.15, 0.7, 0]} rotation={[0, 0, Math.PI / 2]} material={S.steel}>
        <cylinderGeometry args={[0.15, 0.15, 0.4, 10]} />
        <mesh position={[0.15, 0.0, 0]} material={S.dark}>
          <boxGeometry args={[0.04, 0.42, 0.06]} />
        </mesh>
      </mesh>
      <Cyl p={[0.78, 0.7, 0]} r={0.62} h={0.55} m={body} rot={[0, 0, Math.PI / 2]} seg={18} />
      <group ref={impeller} position={[1.07, 0.7, 0]}>
        <Cyl r={0.3} h={0.06} m={S.steel} rot={[0, 0, Math.PI / 2]} seg={10} />
        <Box p={[0.03, 0, 0]} s={[0.04, 0.5, 0.06]} m={S.dark} />
        <Box p={[0.03, 0, 0]} s={[0.04, 0.06, 0.5]} m={S.dark} />
      </group>
      <Cyl p={[0.78, 0.7, 0.72]} r={0.17} h={0.6} m={S.steel} rot={[Math.PI / 2, 0, 0]} seg={10} />
      <Cyl p={[0.78, 1.4, 0]} r={0.14} h={0.9} m={S.steel} seg={10} />
      <Beacon p={[-1.1, 0.18, -0.55]} lamp={lamp} steel={S.steel} h={0.6} />
    </group>
  );
}

export const MODELS: Record<string, (p: ModelProps) => ReactElement> = {
  cnc: Cnc, press: Press, conveyor: Conveyor, robot: Robot, oven: Oven, compressor: Compressor, packaging: Packaging, pump: Pump,
};
