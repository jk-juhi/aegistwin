"use client";
// Factory floor: grid, zone tiles + painted zone names, translucent IT/OT layer plates with stilts down to the floor.
import { Grid } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { LAYER_COLOR, PAD, isMachine, layerY, planLayout, type TwinAsset } from "../model";
import { noRaycast } from "./store";

const LAYER_TITLE: Record<string, string> = { "OT-Control": "OT CONTROL LAYER · PLCs", "OT-Network": "OT / IT NETWORK LAYER", Cloud: "CLOUD LAYER" };

function textTexture(text: string, color: string, wMeters: number, hMeters: number): THREE.CanvasTexture {
  const pxPerM = 96;
  const c = document.createElement("canvas");
  c.width = Math.round(wMeters * pxPerM);
  c.height = Math.round(hMeters * pxPerM);
  const g = c.getContext("2d");
  if (g) {
    g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = color;
    g.font = `700 ${Math.round(c.height * 0.56)}px ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    g.textBaseline = "middle";
    g.textAlign = "left";
    try {
      (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${Math.round(c.height * 0.08)}px`;
    } catch {
      /* older browsers: no letter spacing */
    }
    g.fillText(text, Math.round(c.height * 0.15), c.height / 2 + 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function Label({ text, color, w, x, y, z }: { text: string; color: string; w: number; x: number; y: number; z: number }) {
  const h = 1.15;
  const tex = useMemo(() => textTexture(text, color, w, h), [text, color, w]);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, y, z]} raycast={noRaycast}>
      <planeGeometry args={[w, h]} />
      <meshBasicMaterial map={tex} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

function Plate({ minX, maxX, minZ, maxZ, y, color }: { minX: number; maxX: number; minZ: number; maxZ: number; y: number; color: string }) {
  const w = maxX - minX, d = maxZ - minZ;
  const edges = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.001, d)), [w, d]);
  useEffect(() => () => edges.dispose(), [edges]);
  return (
    <group position={[(minX + maxX) / 2, y, (minZ + maxZ) / 2]}>
      <mesh raycast={noRaycast}>
        <boxGeometry args={[w, 0.06, d]} />
        <meshBasicMaterial color={color} transparent opacity={0.1} depthWrite={false} toneMapped={false} />
      </mesh>
      <lineSegments geometry={edges} raycast={noRaycast}>
        <lineBasicMaterial color={color} transparent opacity={0.6} toneMapped={false} />
      </lineSegments>
    </group>
  );
}

export function Floor({ assets, labels, network }: { assets: TwinAsset[]; labels: boolean; network: boolean }) {
  const plan = useMemo(() => planLayout(assets), [assets]);
  const padEdges = useMemo(() => new THREE.EdgesGeometry(new THREE.PlaneGeometry(PAD * 2, PAD * 2)), []);
  useEffect(() => () => padEdges.dispose(), [padEdges]);
  const stilts = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pts: number[] = [];
    assets.filter((a) => !isMachine(a)).forEach((a) => pts.push(a.pos[0], 0.02, a.pos[1], a.pos[0], layerY(a) - 0.35, a.pos[1]));
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [assets]);
  useEffect(() => () => stilts.dispose(), [stilts]);

  return (
    <group>
      <Grid
        position={[0, -0.01, 0]} args={[10, 10]} cellSize={1} cellThickness={0.6} cellColor="#16233d" sectionSize={5} sectionThickness={1.1} sectionColor="#24385f"
        fadeDistance={170} fadeStrength={1.3} infiniteGrid raycast={noRaycast}
      />
      {plan.zones.map((z) => (
        <group key={z.zone}>
          {z.pads.map((p) => (
            <group key={p.id} position={[p.x, 0.005, p.z]} rotation={[-Math.PI / 2, 0, 0]}>
              <mesh raycast={noRaycast}>
                <planeGeometry args={[PAD * 2 - 0.12, PAD * 2 - 0.12]} />
                <meshBasicMaterial color={z.color} transparent opacity={0.12} depthWrite={false} toneMapped={false} />
              </mesh>
              <lineSegments geometry={padEdges} scale={[1 - 0.12 / (PAD * 2), 1 - 0.12 / (PAD * 2), 1]} position={[0, 0, 0.002]} raycast={noRaycast}>
                <lineBasicMaterial color={z.color} transparent opacity={0.55} toneMapped={false} />
              </lineSegments>
            </group>
          ))}
          {labels && <Label text={z.zone.toUpperCase()} color={z.color} w={z.label.w} x={z.label.x} y={0.03} z={z.label.z} />}
        </group>
      ))}
      {plan.plates.map((p) => {
        const title = LAYER_TITLE[p.zone] ?? p.zone.toUpperCase();
        const w = Math.max(7, title.length * 0.58 + 1.4);
        return (
          <group key={p.zone}>
            <Plate {...p} />
            {labels && <Label text={title} color={LAYER_COLOR[p.zone] ?? p.color} w={w} x={p.minX + w / 2 + 0.2} y={p.y + 0.05} z={p.maxZ - 0.75} />}
          </group>
        );
      })}
      {network && (
        <lineSegments geometry={stilts} raycast={noRaycast}>
          <lineBasicMaterial color="#5b7aa6" transparent opacity={0.28} toneMapped={false} />
        </lineSegments>
      )}
    </group>
  );
}
