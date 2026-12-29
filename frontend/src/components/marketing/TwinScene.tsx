"use client";
// Lightweight 3D "digital twin" teaser: a stylised copy of the SIMULATED plant layout (machines, PLCs, OT network, cloud). Purely illustrative:
// it renders no telemetry and no numbers. Loaded lazily by TwinHero (ssr:false); never rendered for prefers-reduced-motion or when WebGL is missing.
import { Canvas, useFrame, type RootState } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { CLOUD, LINKS, MACHINES, NET, PLCS, cloudPos, netPos, plcPos, pos, type Link } from "./twinLayout";

const CYAN = "#38bdf8";
const VIOLET = "#a78bfa";
const AMBER = "#f59e0b";

function Lines() {
  const geo = useMemo(() => {
    const mk = (kind: Link["kind"]) => {
      const pts: number[] = [];
      for (const k of LINKS) if (k.kind === kind) pts.push(...k.a, ...k.b);
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      return g;
    };
    return { ops: mk("ops"), sec: mk("sec"), hot: mk("hot") };
  }, []);
  return (
    <group>
      <lineSegments geometry={geo.ops}><lineBasicMaterial color={CYAN} transparent opacity={0.28} /></lineSegments>
      <lineSegments geometry={geo.sec}><lineBasicMaterial color={VIOLET} transparent opacity={0.45} /></lineSegments>
      <lineSegments geometry={geo.hot}><lineBasicMaterial color={AMBER} transparent opacity={0.9} /></lineSegments>
    </group>
  );
}

function Machines() {
  const boxes = useMemo(() => MACHINES.map((m) => {
    const g = m.round ? new THREE.CylinderGeometry(m.size[0] / 2, m.size[0] / 2, m.size[1], 16) : new THREE.BoxGeometry(...m.size);
    return { m, g, e: new THREE.EdgesGeometry(g, 30) };
  }), []);
  return (
    <group>
      {boxes.map(({ m, g, e }) => {
        const p = pos(m.at[0], m.at[1], m.size[1] / 2);
        return (
          <group key={m.id} position={p}>
            <mesh geometry={g}><meshStandardMaterial color="#14223c" metalness={0.35} roughness={0.65} emissive={m.hot ? AMBER : "#0b1830"} emissiveIntensity={m.hot ? 0.18 : 0.4} /></mesh>
            <lineSegments geometry={e}><lineBasicMaterial color={m.hot ? AMBER : CYAN} transparent opacity={m.hot ? 0.95 : 0.55} /></lineSegments>
          </group>
        );
      })}
    </group>
  );
}

function Nodes() {
  const octa = useMemo(() => new THREE.OctahedronGeometry(0.28), []);
  const box = useMemo(() => new THREE.BoxGeometry(0.42, 0.42, 0.42), []);
  const sph = useMemo(() => new THREE.SphereGeometry(0.3, 14, 14), []);
  return (
    <group>
      {PLCS.map((p) => <mesh key={p.id} geometry={octa} position={plcPos(p.id)}><meshStandardMaterial color={VIOLET} emissive={VIOLET} emissiveIntensity={0.7} /></mesh>)}
      {NET.map((n, i) => <mesh key={n.id} geometry={box} position={netPos(i)}><meshStandardMaterial color="#6d5bd0" emissive={VIOLET} emissiveIntensity={0.5} /></mesh>)}
      {CLOUD.map((c, i) => <mesh key={c.id} geometry={sph} position={cloudPos(i)}><meshStandardMaterial color="#1b2b4d" emissive={CYAN} emissiveIntensity={0.35} wireframe /></mesh>)}
    </group>
  );
}

/** Small spheres travelling along links (data flowing up to the PLCs / the cloud). Positions are updated in a single frame loop. */
function Pulses() {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const items = useMemo(() => LINKS.map((l, i) => ({ l, speed: 0.12 + (i % 5) * 0.035, phase: (i * 0.37) % 1 })), []);
  const geo = useMemo(() => new THREE.SphereGeometry(0.07, 8, 8), []);
  const hotGeo = useMemo(() => new THREE.SphereGeometry(0.13, 10, 10), []);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    items.forEach((it, i) => {
      const m = refs.current[i];
      if (!m) return;
      const u = (t * it.speed + it.phase) % 1;
      m.position.set(it.l.a[0] + (it.l.b[0] - it.l.a[0]) * u, it.l.a[1] + (it.l.b[1] - it.l.a[1]) * u, it.l.a[2] + (it.l.b[2] - it.l.a[2]) * u);
    });
  });
  return (
    <group>
      {items.map((it, i) => (
        <mesh key={i} ref={(el) => { refs.current[i] = el; }} geometry={it.l.kind === "hot" ? hotGeo : geo}>
          <meshBasicMaterial color={it.l.kind === "hot" ? AMBER : it.l.kind === "sec" ? VIOLET : CYAN} />
        </mesh>
      ))}
    </group>
  );
}

/** Breathing amber ring on the machine that is "misbehaving" in the story, to hint at cross-domain correlation. */
function Alert() {
  const ring = useRef<THREE.Mesh>(null);
  const ring2 = useRef<THREE.Mesh>(null);
  const m = MACHINES[0];
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    for (const [r, off] of [[ring.current, 0], [ring2.current, 0.5]] as const) {
      if (!r) continue;
      const u = (t * 0.5 + off) % 1;
      r.scale.setScalar(1 + u * 1.8);
      (r.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - u);
    }
  });
  const p = pos(m.at[0], m.at[1], 0.03);
  return (
    <group position={p} rotation-x={-Math.PI / 2}>
      {[ring, ring2].map((r, i) => (
        <mesh key={i} ref={r}><ringGeometry args={[1.0, 1.08, 48]} /><meshBasicMaterial color={AMBER} transparent opacity={0.5} side={THREE.DoubleSide} depthWrite={false} /></mesh>
      ))}
    </group>
  );
}

function Rig({ children }: { children: React.ReactNode }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock, pointer }) => {
    if (!g.current) return;
    const t = clock.getElapsedTime();
    const target = 0.62 + Math.sin(t * 0.12) * 0.28 + pointer.x * 0.12;
    g.current.rotation.y += (target - g.current.rotation.y) * 0.04;
  });
  return <group ref={g} position={[0, -1.2, 0.4]}>{children}</group>;
}

export default function TwinScene({ onLost, onReady, active = true }: { onLost?: () => void; onReady?: () => void; active?: boolean }) {
  const onCreated = (s: RootState) => {
    s.gl.domElement.addEventListener("webglcontextlost", (e) => { e.preventDefault(); onLost?.(); });
    onReady?.();
  };
  return (
    <Canvas
      camera={{ position: [18, 13.5, 21.5], fov: 34 }}
      dpr={[1, 1.5]}
      frameloop={active ? "always" : "never"}
      gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
      onCreated={onCreated}
      aria-hidden="true"
    >
      <fog attach="fog" args={["#060a12", 38, 80]} />
      <ambientLight intensity={0.9} />
      <directionalLight position={[6, 10, 4]} intensity={1.6} color="#cfe8ff" />
      <pointLight position={[-6, 4, -4]} intensity={18} color={VIOLET} distance={16} />
      <Rig>
        <gridHelper args={[26, 26, "#24456e", "#10213b"]} position={[0, 0, -3]} />
        <Machines />
        <Nodes />
        <Lines />
        <Pulses />
        <Alert />
      </Rig>
    </Canvas>
  );
}
