"use client";
// All topology links as fat dashed lines (three/addons Line2). One component, one useFrame for every link; created imperatively and disposed on unmount.
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { SECURITY_COLOR, anchorOf, isMachine, relOf, type LinkMark, type TwinAsset, type TwinLink } from "../model";
import type { StoreRef } from "./store";

interface Item {
  line: Line2;
  mat: LineMaterial;
  geom: LineGeometry;
  rel: ReturnType<typeof relOf>;
  idx: number;
  base: THREE.Color;
  // smoothed visual state
  op: number;
  w: number;
  mix: number;
  flowing: number;
  dash: number;
}

const OPACITY: Record<LinkMark | "none", number> = { none: 0.55, near: 0.8, path: 1, sel: 1, dim: 0.1 };
const tmp = new THREE.Color();
const vsec = new THREE.Color(SECURITY_COLOR);
const noRaycast = () => undefined;

function arc(a: THREE.Vector3, b: THREE.Vector3, lift: number, n = 28): number[] {
  const c = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  c.y += lift * 2; // quadratic bezier apex = lift
  const out: number[] = [];
  const p = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    p.set(u * u * a.x + 2 * u * t * c.x + t * t * b.x, u * u * a.y + 2 * u * t * c.y + t * t * b.y, u * u * a.z + 2 * u * t * c.z + t * t * b.z);
    out.push(p.x, p.y, p.z);
  }
  return out;
}

export function Links({ assets, links, store }: { assets: TwinAsset[]; links: TwinLink[]; store: StoreRef }) {
  const size = useThree((s) => s.size);
  const group = useMemo(() => new THREE.Group(), []);
  const items = useMemo<Item[]>(() => {
    const byId = new Map(assets.map((a) => [a.id, a]));
    const out: Item[] = [];
    links.forEach((l, idx) => {
      const A = byId.get(l.source), B = byId.get(l.target);
      if (!A || !B) return;
      const rel = relOf(l.relation);
      const a = new THREE.Vector3(...anchorOf(A));
      const b = new THREE.Vector3(...anchorOf(B));
      const dist = a.distanceTo(b);
      const bothMachines = isMachine(A) && isMachine(B);
      const lift = rel.physical ? (bothMachines ? 0.9 + dist * 0.1 : 0.8) : 0.5 + dist * 0.05;
      const geom = new LineGeometry();
      geom.setPositions(arc(a, b, lift));
      const base = new THREE.Color(rel.color);
      const mat = new LineMaterial({ color: base.getHex(), linewidth: rel.width, transparent: true, opacity: 0.55, dashed: true, dashSize: 1000, gapSize: 0, depthWrite: false, alphaToCoverage: false });
      const line = new Line2(geom, mat);
      line.computeLineDistances();
      line.raycast = noRaycast;
      line.frustumCulled = false;
      group.add(line);
      out.push({ line, mat, geom, rel, idx, base, op: 0.55, w: rel.width, mix: 0, flowing: 0, dash: 1000 });
    });
    return out;
  }, [assets, links, group]);

  useEffect(
    () => () => {
      items.forEach((it) => {
        group.remove(it.line);
        it.geom.dispose();
        it.mat.dispose();
      });
    },
    [items, group],
  );
  useEffect(() => {
    items.forEach((it) => it.mat.resolution.set(size.width, size.height));
  }, [items, size.width, size.height]);

  useFrame((_, dtRaw) => {
    const st = store.current;
    const reduced = st.reduced;
    const dt = Math.min(dtRaw, 0.1);
    const k = reduced ? 1 : 1 - Math.exp(-Math.min(dtRaw, 0.6) * 5);
    for (const it of items) {
      const on = it.rel.physical ? st.layers.operations : st.layers.network;
      it.line.visible = on;
      if (!on) continue;
      const mark: LinkMark | "none" = st.marks.get(it.idx) ?? "none";
      const secOn = st.layers.security;
      const effMark = !secOn && (mark === "path" || mark === "near") ? "none" : mark;
      const targetOp = OPACITY[effMark] * (it.rel.physical && effMark === "none" ? 1.1 : 1);
      const targetW = it.rel.width * (effMark === "path" ? 2.1 : effMark === "sel" ? 1.6 : effMark === "near" ? 1.3 : 1);
      const targetMix = effMark === "path" ? 1 : effMark === "near" ? 0.45 : 0;
      it.op += (targetOp - it.op) * k;
      it.w += (targetW - it.w) * k;
      it.mix += (targetMix - it.mix) * k;
      // dash pattern: relation style normally; moving violet dashes for a highlighted security path
      const flowing = effMark === "path" ? 1 : 0;
      it.flowing += (flowing - it.flowing) * k;
      const [d0, g0] = it.rel.dash ?? [1000, 0];
      const [d1, g1] = effMark === "path" ? [0.8, 0.45] : [d0, g0];
      it.mat.dashSize = d1;
      it.mat.gapSize = g1;
      it.mat.opacity = it.op;
      it.mat.linewidth = it.w;
      tmp.copy(it.base).lerp(vsec, it.mix);
      it.mat.color.copy(tmp);
      const speed = effMark === "path" ? 2.2 : it.rel.flow;
      if (!reduced && speed > 0 && d1 < 100) it.mat.dashOffset -= dt * speed;
    }
  });
  return <primitive object={group} />;
}
