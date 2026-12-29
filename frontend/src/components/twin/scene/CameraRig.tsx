"use client";
// Orbit controls with sane limits + animated camera presets / focus-on-asset, labels projected to DOM, and the store <-> canvas bridge.
import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type MutableRefObject } from "react";
import * as THREE from "three";
import type { StoreRef } from "./store";

export type CamInput = { kind: "preset"; pos: [number, number, number]; target: [number, number, number] } | { kind: "focus"; target: [number, number, number] };
export type CamCmd = CamInput & { nonce: number };

interface Ctl {
  target: THREE.Vector3;
  update: () => boolean | void;
  addEventListener: (t: string, f: () => void) => void;
  removeEventListener: (t: string, f: () => void) => void;
  listenToKeyEvents?: (el: HTMLElement) => void;
  stopListenToKeyEvents?: () => void;
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function Controls({ initialTarget }: { initialTarget: [number, number, number] }) {
  return (
    <OrbitControls
      makeDefault enableDamping dampingFactor={0.09} target={initialTarget} minDistance={7} maxDistance={165} minPolarAngle={0.01} maxPolarAngle={Math.PI / 2 - 0.03}
      zoomSpeed={0.8} rotateSpeed={0.6} panSpeed={0.8} screenSpacePanning={false} keyPanSpeed={14}
    />
  );
}

export function CameraRig({ cmd, initial, store }: { cmd: CamCmd | null; initial: { pos: [number, number, number]; target: [number, number, number] }; store: StoreRef }) {
  const controls = useThree((s) => s.controls) as unknown as Ctl | null;
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const goal = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);

  // keep the orbit target inside the plant, shifting the camera with it
  useEffect(() => {
    if (!controls) return;
    const onChange = () => {
      const t = controls.target;
      const nx = clamp(t.x, -42, 42), ny = clamp(t.y, 0, 14), nz = clamp(t.z, -48, 32);
      if (nx !== t.x || ny !== t.y || nz !== t.z) {
        camera.position.add(new THREE.Vector3(nx - t.x, ny - t.y, nz - t.z));
        t.set(nx, ny, nz);
      }
    };
    const cancel = () => {
      goal.current = null;
    };
    controls.addEventListener("change", onChange);
    controls.addEventListener("start", cancel);
    const el = gl.domElement;
    el.tabIndex = 0;
    el.setAttribute("role", "group");
    el.setAttribute("aria-label", "3D digital twin of the simulated plant. Drag to orbit, scroll to zoom, arrow keys to pan. Use the asset list to select machines with the keyboard.");
    controls.listenToKeyEvents?.(el);
    return () => {
      controls.removeEventListener("change", onChange);
      controls.removeEventListener("start", cancel);
      controls.stopListenToKeyEvents?.();
    };
  }, [controls, camera, gl]);

  const applied = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!controls || size.width < 2 || size.height < 2) return;
    const c: CamCmd = cmd ?? { nonce: -1, kind: "preset", pos: initial.pos, target: initial.target };
    if (applied.current === c.nonce) return;
    const instant = applied.current === undefined;
    applied.current = c.nonce;
    const aspect = size.width / Math.max(1, size.height);
    const fit = aspect < 1.1 ? clamp(1.25 / aspect, 1, 2.4) : 1;
    const target = new THREE.Vector3(...c.target);
    let pos: THREE.Vector3;
    if (c.kind === "preset") {
      const p = new THREE.Vector3(...c.pos);
      pos = target.clone().add(p.sub(target).multiplyScalar(fit));
    } else {
      const off = camera.position.clone().sub(controls.target);
      const dist = clamp(off.length(), 11, 20);
      pos = target.clone().add(off.normalize().multiplyScalar(dist));
    }
    if (instant || store.current.reduced) {
      camera.position.copy(pos);
      controls.target.copy(target);
      controls.update();
      goal.current = null;
    } else {
      goal.current = { pos, target };
    }
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cmd, controls, size.width > 1 && size.height > 1]);

  useFrame((_, dt) => {
    const g = goal.current;
    if (!g || !controls) return;
    const k = 1 - Math.exp(-Math.min(dt, 0.1) * 4.5);
    camera.position.lerp(g.pos, k);
    controls.target.lerp(g.target, k);
    controls.update();
    if (camera.position.distanceTo(g.pos) < 0.08 && controls.target.distanceTo(g.target) < 0.08) {
      camera.position.copy(g.pos);
      controls.target.copy(g.target);
      controls.update();
      goal.current = null;
    } else invalidate();
  });
  return null;
}

/** Projects each asset's label anchor to the screen and moves the matching DOM element (outside the canvas) - no React work per frame. */
export function LabelProjector({ anchors, els }: { anchors: Map<string, [number, number, number]>; els: MutableRefObject<Map<string, HTMLElement>> }) {
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, size }) => {
    els.current.forEach((el, id) => {
      const p = anchors.get(id);
      if (!p) return;
      v.set(p[0], p[1], p[2]).project(camera);
      if (v.z > 1 || v.z < -1 || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) {
        el.style.visibility = "hidden";
        return;
      }
      el.style.visibility = "visible";
      el.style.transform = `translate3d(${Math.round((v.x * 0.5 + 0.5) * size.width)}px, ${Math.round((-v.y * 0.5 + 0.5) * size.height)}px, 0)`;
    });
  });
  return null;
}

/** Hands the canvas' invalidate() to the (React-side) store and reports WebGL context loss. */
export function Bridge({ store, onFail }: { store: StoreRef; onFail: (reason: string) => void }) {
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  const three = useThree();
  useEffect(() => {
    // development only: lets the dev tools / headless checks read renderer.info and the camera
    if (process.env.NODE_ENV === "production") return;
    (window as unknown as { __twin?: unknown }).__twin = three;
    return () => {
      delete (window as unknown as { __twin?: unknown }).__twin;
    };
  }, [three]);
  useEffect(() => {
    const st = store.current;
    st.invalidate = invalidate;
    const el = gl.domElement;
    const lost = (e: Event) => {
      e.preventDefault();
      onFail("The browser lost the WebGL context.");
    };
    el.addEventListener("webglcontextlost", lost);
    invalidate();
    return () => {
      el.removeEventListener("webglcontextlost", lost);
      st.invalidate = () => undefined;
    };
  }, [store, invalidate, gl, onFail]);
  return null;
}
