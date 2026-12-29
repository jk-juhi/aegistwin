"use client";
// One component per asset. Targets come from the mutable store (1 Hz); everything visible is smoothed and animated here in useFrame.
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { EMPTY_VIS, INCIDENT_COLOR, SECURITY_COLOR, SHAPE_INFO, TONE_COLOR, dimsOf, heatRgb, layerY, shapeOf, type Tone, type TwinAsset, type Vis } from "../model";
import { MODELS } from "./models";
import { NODE_MODELS, NODE_SIZE } from "./nodes";
import { newAnim, useShared, type Anim } from "./shared";
import { noRaycast, type StoreRef } from "./store";

export interface NodeProps {
  asset: TwinAsset;
  store: StoreRef;
  onHover: (id: string | null) => void;
  onSelect: (id: string | null) => void;
}

const BASE = new THREE.Color("#66768f");
const tmpA = new THREE.Color();
const tmpB = new THREE.Color();
const rgb: [number, number, number] = [0, 0, 0];
const GLOW: Record<Tone, number> = { ok: 0.14, warn: 0.3, alarm: 0.4, warming: 0.26, idle: 0, offline: 0 };
const RING_OP: Record<Tone, number> = { ok: 0.5, warn: 0.85, alarm: 0.95, warming: 0.75, idle: 0.28, offline: 0.18 };
const damp = (cur: number, target: number, k: number) => cur + (target - cur) * k;
const matOf = (m: THREE.Mesh | null) => (m ? (m.material as THREE.MeshBasicMaterial) : null);

interface Fx { glow: number; dim: number; ringOp: number; sec: number; sel: number; hov: number; inc: number; col: THREE.Color }
const newFx = (): Fx => ({ glow: 0, dim: 1, ringOp: 0.2, sec: 0, sel: 0, hov: 0, inc: 0, col: new THREE.Color(TONE_COLOR.offline) });

/** Shared effect meshes: status ring, alarm halo, security rings, selection / hover rings, incident marker. All non-pickable. */
function Effects({ R, h, refs }: { R: number; h: number; refs: EffectRefs }) {
  return (
    <>
      <mesh ref={refs.ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]} raycast={noRaycast}>
        <ringGeometry args={[R, R + 0.16, 56]} />
        <meshBasicMaterial transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={refs.halo} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]} raycast={noRaycast} visible={false}>
        <ringGeometry args={[R + 0.2, R + 1.3, 56]} />
        <meshBasicMaterial transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} color={TONE_COLOR.alarm} />
      </mesh>
      <mesh ref={refs.secGround} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.07, 0]} raycast={noRaycast} visible={false}>
        <ringGeometry args={[R + 0.28, R + 0.52, 56]} />
        <meshBasicMaterial transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} color={SECURITY_COLOR} />
      </mesh>
      <mesh ref={refs.secScan} rotation={[Math.PI / 2, 0, 0]} raycast={noRaycast} visible={false}>
        <torusGeometry args={[R * 0.82, 0.05, 8, 56]} />
        <meshBasicMaterial transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} color={SECURITY_COLOR} />
      </mesh>
      <mesh ref={refs.secShell} position={[0, h / 2, 0]} raycast={noRaycast} visible={false}>
        <cylinderGeometry args={[R * 0.82, R * 0.82, h, 40, 1, true]} />
        <meshBasicMaterial transparent depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} toneMapped={false} color={SECURITY_COLOR} />
      </mesh>
      <mesh ref={refs.sel} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.09, 0]} raycast={noRaycast} visible={false}>
        <ringGeometry args={[R + 0.6, R + 0.78, 56]} />
        <meshBasicMaterial transparent depthWrite={false} toneMapped={false} color="#f8fafc" />
      </mesh>
      <mesh ref={refs.hov} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.09, 0]} raycast={noRaycast} visible={false}>
        <ringGeometry args={[R + 0.3, R + 0.4, 56]} />
        <meshBasicMaterial transparent depthWrite={false} toneMapped={false} color="#cbd5e1" />
      </mesh>
      <mesh ref={refs.inc} position={[0, h + 1.5, 0]} rotation={[Math.PI, 0, 0]} raycast={noRaycast} visible={false}>
        <coneGeometry args={[0.32, 0.7, 4]} />
        <meshBasicMaterial toneMapped={false} color={INCIDENT_COLOR} />
      </mesh>
    </>
  );
}
interface EffectRefs {
  ring: RefObject<THREE.Mesh | null>;
  halo: RefObject<THREE.Mesh | null>;
  secGround: RefObject<THREE.Mesh | null>;
  secScan: RefObject<THREE.Mesh | null>;
  secShell: RefObject<THREE.Mesh | null>;
  sel: RefObject<THREE.Mesh | null>;
  hov: RefObject<THREE.Mesh | null>;
  inc: RefObject<THREE.Mesh | null>;
}
function useEffectRefs(): EffectRefs {
  return {
    ring: useRef<THREE.Mesh>(null), halo: useRef<THREE.Mesh>(null), secGround: useRef<THREE.Mesh>(null), secScan: useRef<THREE.Mesh>(null),
    secShell: useRef<THREE.Mesh>(null), sel: useRef<THREE.Mesh>(null), hov: useRef<THREE.Mesh>(null), inc: useRef<THREE.Mesh>(null),
  };
}

/** Per-frame update of the shared effects from the smoothed `fx` values. */
function updateEffects(refs: EffectRefs, fx: Fx, a: Anim, id: string, st: Vis | undefined, store: StoreRef["current"], h: number, R: number) {
  const reduced = store.reduced;
  const pulse = reduced ? 0.7 : 0.5 + 0.5 * Math.sin(a.t * 4.2);
  const ring = matOf(refs.ring.current);
  if (ring) {
    ring.color.copy(fx.col);
    ring.opacity = fx.ringOp * (st?.tone === "warming" && !reduced ? 0.55 + 0.45 * pulse : 1);
  }
  const halo = refs.halo.current;
  if (halo) {
    halo.visible = a.alarm > 0.02;
    if (halo.visible) {
      (halo.material as THREE.MeshBasicMaterial).opacity = a.alarm * (0.22 + 0.4 * pulse);
      halo.scale.setScalar(reduced ? 1 : 1 + 0.12 * pulse);
    }
  }
  const secOn = store.layers.security && fx.sec > 0.02;
  const sg = refs.secGround.current, ss = refs.secScan.current, sh = refs.secShell.current;
  if (sg) {
    sg.visible = secOn;
    if (secOn) (sg.material as THREE.MeshBasicMaterial).opacity = 0.3 + 0.65 * fx.sec;
  }
  if (ss) {
    ss.visible = secOn;
    if (secOn) {
      ss.position.y = 0.25 + (h - 0.2) * (reduced ? 0.5 : 0.5 + 0.5 * Math.sin(a.t * 1.1));
      (ss.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.6 * fx.sec;
    }
  }
  if (sh) {
    sh.visible = secOn;
    if (secOn) (sh.material as THREE.MeshBasicMaterial).opacity = 0.05 + 0.2 * fx.sec * (0.7 + 0.3 * pulse);
  }
  const sel = refs.sel.current;
  if (sel) {
    sel.visible = fx.sel > 0.02;
    if (sel.visible) {
      (sel.material as THREE.MeshBasicMaterial).opacity = fx.sel * (0.75 + 0.25 * pulse);
      sel.scale.setScalar(reduced ? 1 : 1 + 0.02 * Math.sin(a.t * 3));
    }
  }
  const hov = refs.hov.current;
  if (hov) {
    hov.visible = fx.hov > 0.02 && fx.sel < 0.5;
    if (hov.visible) (hov.material as THREE.MeshBasicMaterial).opacity = fx.hov * 0.7;
  }
  const inc = refs.inc.current;
  if (inc) {
    inc.visible = fx.inc > 0.02;
    if (inc.visible) {
      inc.position.y = h + 1.5 + (reduced ? 0 : 0.18 * Math.sin(a.t * 2.4));
      inc.rotation.y = reduced ? 0 : a.t * 1.5;
      inc.scale.setScalar(fx.inc);
    }
  }
  void id;
}

// ------------------------------------------------------------------------------------------------ machines
export const MachineNode = memo(function MachineNode({ asset, store, onHover, onSelect }: NodeProps) {
  const S = useShared();
  const id = asset.id;
  const [w, h, d] = dimsOf(asset);
  const R = Math.max(w, d) / 2 + 0.45;
  const Model = MODELS[asset.profile ?? ""];
  const anim = useMemo(() => ({ current: newAnim() }), []);
  const fx = useMemo(newFx, []);
  const body = useMemo(() => new THREE.MeshStandardMaterial({ color: BASE, roughness: 0.5, metalness: 0.35 }), []);
  const lamp = useMemo(() => new THREE.MeshBasicMaterial({ color: TONE_COLOR.offline, toneMapped: false }), []);
  useEffect(
    () => () => {
      body.dispose();
      lamp.dispose();
    },
    [body, lamp],
  );
  const refs = useEffectRefs();
  const models = useRef<THREE.Group>(null);
  const shaker = useRef<THREE.Group>(null);

  useFrame((state, dtRaw) => {
    const st = store.current;
    const vis = st.vis.get(id) ?? EMPTY_VIS;
    const a = anim.current;
    const reduced = st.reduced;
    const dt = Math.min(dtRaw, 0.1);
    const k = reduced ? 1 : 1 - Math.exp(-Math.min(dtRaw, 0.6) * 3.2);
    a.t = state.clock.elapsedTime;
    a.speed = damp(a.speed, reduced ? 0 : vis.speed, k);
    a.vib = damp(a.vib, reduced ? 0 : vis.vib, k);
    a.heat = damp(a.heat, vis.heat, k);
    a.pres = damp(a.pres, vis.pres, k);
    a.alarm = damp(a.alarm, vis.tone === "alarm" ? 1 : 0, k);
    if (!reduced) a.phase += dt * a.speed;

    tmpA.set(TONE_COLOR[vis.tone]);
    fx.col.lerp(tmpA, k);
    fx.glow = damp(fx.glow, GLOW[vis.tone], k);
    fx.dim = damp(fx.dim, vis.tone === "idle" || vis.tone === "offline" ? 1 : 0, k);
    fx.ringOp = damp(fx.ringOp, RING_OP[vis.tone], k);
    fx.sec = damp(fx.sec, vis.sec, k);
    fx.sel = damp(fx.sel, st.selected === id ? 1 : 0, k);
    fx.hov = damp(fx.hov, st.hover === id ? 1 : 0, k);
    fx.inc = damp(fx.inc, vis.incident ? 1 : 0, k);

    const pulse = reduced ? 0.7 : 0.5 + 0.5 * Math.sin(a.t * 5);
    const heatOn = st.layers.heat;
    if (heatOn) {
      heatRgb(a.heat, rgb);
      tmpB.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
      body.color.copy(BASE).lerp(tmpB, 0.85);
      body.emissive.copy(tmpB);
      body.emissiveIntensity = 0.22 + (vis.tone === "alarm" ? 0.2 * pulse : 0);
    } else {
      body.color.copy(BASE).lerp(fx.col, vis.tone === "idle" || vis.tone === "offline" ? 0.18 : 0.58).multiplyScalar(1 - 0.38 * fx.dim);
      body.emissive.copy(fx.col);
      body.emissiveIntensity = fx.glow * (vis.tone === "alarm" ? 0.6 + 0.8 * pulse : vis.tone === "warming" ? 0.7 + 0.5 * pulse : 1) + (st.hover === id || st.selected === id ? 0.06 : 0);
    }
    const blink = vis.tone === "alarm" && !reduced ? (Math.sin(a.t * 7) > 0 ? 1 : 0.25) : 1;
    lamp.color.copy(fx.col).multiplyScalar((vis.tone === "idle" || vis.tone === "offline" ? 0.4 : 1) * blink);

    if (models.current) models.current.visible = st.layers.operations;
    if (shaker.current) {
      const amp = reduced || a.speed < 0.03 ? 0 : Math.min(0.06, 0.007 * a.vib);
      shaker.current.position.set(Math.sin(a.t * 53 + w) * amp, Math.sin(a.t * 71) * amp * 0.4, Math.sin(a.t * 61 + h) * amp * 0.7);
    }
    updateEffects(refs, fx, a, id, vis, st, h, R);
  });

  return (
    <group
      position={[asset.pos[0], 0, asset.pos[1]]}
      onPointerOver={(e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        onHover(id);
      }}
      onPointerOut={() => onHover(null)}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        onSelect(id);
      }}
    >
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} material={S.blob} raycast={noRaycast}>
        <planeGeometry args={[w * 1.5, d * 1.5]} />
      </mesh>
      <group ref={models}>
        <group ref={shaker}>{Model && <Model anim={anim} body={body} lamp={lamp} id={id} />}</group>
      </group>
      <mesh position={[0, h / 2, 0]} visible={false}>
        <boxGeometry args={[w + 0.3, h + 0.3, d + 0.3]} />
        <meshBasicMaterial />
      </mesh>
      <Effects R={R} h={h} refs={refs} />
    </group>
  );
});

// ------------------------------------------------------------------------------------------------ IT / OT nodes
export const ItNode = memo(function ItNode({ asset, store, onHover, onSelect }: NodeProps) {
  const id = asset.id;
  const shape = shapeOf(asset);
  const y = layerY(asset);
  const size = NODE_SIZE[shape];
  const R = size * 0.72;
  const hh = 1.4;
  const Model = NODE_MODELS[shape];
  const color = SHAPE_INFO[shape].color;
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.3, emissive: color, emissiveIntensity: 0.14 }), [color]);
  useEffect(() => () => mat.dispose(), [mat]);
  const fx = useMemo(newFx, []);
  const anim = useMemo(() => ({ current: newAnim() }), []);
  const refs = useEffectRefs();
  const g = useRef<THREE.Group>(null);
  const bob = shape.startsWith("cloud");
  const seed = useMemo(() => id.length * 1.7, [id]);

  useFrame((state, dtRaw) => {
    const st = store.current;
    const vis = st.vis.get(id) ?? EMPTY_VIS;
    const a = anim.current;
    const reduced = st.reduced;
    const k = reduced ? 1 : 1 - Math.exp(-Math.min(dtRaw, 0.6) * 3.2);
    a.t = state.clock.elapsedTime;
    fx.sec = damp(fx.sec, vis.sec, k);
    fx.sel = damp(fx.sel, st.selected === id ? 1 : 0, k);
    fx.hov = damp(fx.hov, st.hover === id ? 1 : 0, k);
    fx.inc = damp(fx.inc, vis.incident ? 1 : 0, k);
    mat.emissiveIntensity = 0.14 + (st.hover === id || st.selected === id ? 0.2 : 0) + 0.25 * fx.sec;
    if (g.current && bob) g.current.position.y = reduced ? 0 : 0.1 * Math.sin(a.t * 0.9 + seed);
    // IT nodes have no operational status ring; the halo/status ring stay hidden
    if (refs.ring.current) refs.ring.current.visible = false;
    updateEffects(refs, fx, a, id, undefined, st, hh, R);
  });

  return (
    <group
      position={[asset.pos[0], y, asset.pos[1]]}
      onPointerOver={(e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        onHover(id);
      }}
      onPointerOut={() => onHover(null)}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        onSelect(id);
      }}
    >
      <group ref={g}>{Model && <Model m={mat} />}</group>
      <group position={[0, -0.31, 0]}>
        <Effects R={R} h={hh} refs={refs} />
      </group>
      <mesh visible={false}>
        <boxGeometry args={[size + 0.4, 1.6, size + 0.4]} />
        <meshBasicMaterial />
      </mesh>
    </group>
  );
});
