"use client";
// IT/OT layer node shapes (PLC, switch, firewall, gateway, HMI, historian, cloud services). `m` is the node's tinted material, `dark` a neutral dark material.
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type ReactElement } from "react";
import * as THREE from "three";
import type { Shape } from "../model";
import { Box, Cyl, useShared } from "./shared";

interface P { m: THREE.Material }

function Plc({ m }: P) {
  const S = useShared();
  const led = useMemo(() => new THREE.MeshBasicMaterial({ color: "#e0f2fe" }), []);
  useEffect(() => () => led.dispose(), [led]);
  return (
    <group>
      <Box p={[0, -0.28, 0]} s={[1.7, 0.08, 0.6]} m={S.steel} />
      <Box s={[1.4, 0.8, 0.8]} m={m} />
      {[-0.45, 0, 0.45].map((x) => (
        <Box key={x} p={[x, 0, 0.41]} s={[0.32, 0.56, 0.04]} m={S.dark} />
      ))}
      {[-0.45, 0, 0.45].map((x) => (
        <Box key={x} p={[x, 0.22, 0.44]} s={[0.1, 0.05, 0.02]} m={led} />
      ))}
    </group>
  );
}
function Switch({ m }: P) {
  const S = useShared();
  return (
    <group>
      <Box s={[2.0, 0.38, 1.0]} m={m} />
      {Array.from({ length: 8 }, (_, i) => (
        <Box key={i} p={[-0.75 + i * 0.215, -0.02, 0.51]} s={[0.15, 0.13, 0.04]} m={S.dark} />
      ))}
      <Box p={[0.8, 0.12, 0.51]} s={[0.2, 0.05, 0.02]} m={S.white} />
    </group>
  );
}
function Firewall({ m }: P) {
  const S = useShared();
  return (
    <group>
      {[0, 1, 2].map((i) => (
        <Box key={i} p={[(i % 2 ? 0.14 : -0.14), -0.33 + i * 0.34, 0]} s={[1.5, 0.3, 0.7]} m={i === 1 ? S.dark : m} />
      ))}
      <Box p={[0, 0.0, 0.36]} s={[0.5, 0.5, 0.03]} m={S.white} />
    </group>
  );
}
function Gateway({ m }: P) {
  const S = useShared();
  const ring = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    if (ring.current && state.frameloop === "always") ring.current.rotation.z = state.clock.elapsedTime * 0.8;
  });
  return (
    <group>
      <Cyl p={[0, -0.05, 0]} r={0.72} h={0.5} m={m} seg={6} />
      <Cyl p={[0.35, 0.55, 0]} r={0.035} h={0.8} m={S.steel} seg={6} />
      <mesh position={[0.35, 1.0, 0]} material={S.white}>
        <sphereGeometry args={[0.07, 8, 6]} />
      </mesh>
      <mesh ref={ring} position={[0.35, 1.0, 0]} rotation={[Math.PI / 2, 0, 0]} material={S.steel}>
        <torusGeometry args={[0.2, 0.012, 6, 24]} />
      </mesh>
    </group>
  );
}
function Hmi({ m }: P) {
  const S = useShared();
  return (
    <group>
      <Box p={[0, 0.2, 0]} s={[1.3, 0.85, 0.1]} m={m} />
      <mesh position={[0, 0.2, 0.06]} material={S.screen}>
        <planeGeometry args={[1.15, 0.7]} />
      </mesh>
      <Cyl p={[0, -0.3, 0]} r={0.06} h={0.3} m={S.dark} seg={8} />
      <Box p={[0, -0.47, 0]} s={[0.6, 0.05, 0.35]} m={S.dark} />
      <Box p={[0, -0.43, 0.55]} s={[1.0, 0.05, 0.3]} m={m} />
    </group>
  );
}
function Historian({ m }: P) {
  const S = useShared();
  return (
    <group>
      {[-0.4, 0, 0.4].map((y, i) => (
        <group key={y}>
          <Cyl p={[0, y, 0]} r={0.6} h={0.3} m={m} seg={20} />
          <Cyl p={[0, y + 0.153, 0]} r={0.61} h={0.02} m={S.dark} seg={20} />
          <mesh position={[0.3, y, 0.55]} material={S.white}>
            <sphereGeometry args={[0.045 + 0 * i, 6, 4]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
function CloudHub({ m }: P) {
  return (
    <group>
      {([[-0.5, -0.12, 0, 0.38], [0, 0.1, 0, 0.55], [0.52, -0.1, 0, 0.4], [0.05, -0.2, 0.2, 0.45]] as [number, number, number, number][]).map(([x, y, z, r], i) => (
        <mesh key={i} position={[x, y, z]} material={m}>
          <sphereGeometry args={[r, 14, 10]} />
        </mesh>
      ))}
    </group>
  );
}
function CloudDb({ m }: P) {
  const S = useShared();
  return (
    <group>
      {[-0.42, 0, 0.42].map((y) => (
        <group key={y}>
          <Cyl p={[0, y, 0]} r={0.62} h={0.34} m={m} seg={20} />
          <Cyl p={[0, y + 0.18, 0]} r={0.63} h={0.02} m={S.white} seg={20} />
        </group>
      ))}
    </group>
  );
}
function CloudMl({ m }: P) {
  const g = useRef<THREE.Group>(null);
  const wire = useMemo(() => new THREE.MeshBasicMaterial({ color: "#ede9fe", wireframe: true }), []);
  useEffect(() => () => wire.dispose(), [wire]);
  useFrame((state) => {
    if (g.current && state.frameloop === "always") g.current.rotation.y = state.clock.elapsedTime * 0.5;
  });
  return (
    <group ref={g}>
      <mesh material={m}>
        <icosahedronGeometry args={[0.62, 0]} />
      </mesh>
      <mesh material={wire} scale={1.04}>
        <icosahedronGeometry args={[0.62, 0]} />
      </mesh>
    </group>
  );
}

export const NODE_MODELS: Partial<Record<Shape, (p: P) => ReactElement>> = {
  plc: Plc, switch: Switch, firewall: Firewall, gateway: Gateway, hmi: Hmi, historian: Historian, cloud_hub: CloudHub, cloud_db: CloudDb, cloud_ml: CloudMl,
};
export const NODE_SIZE: Record<Shape, number> = { machine: 1, plc: 1.5, switch: 2.0, firewall: 1.6, gateway: 1.5, hmi: 1.4, historian: 1.3, cloud_hub: 1.6, cloud_db: 1.3, cloud_ml: 1.3, generic: 1.2 };
