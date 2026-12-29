"use client";
// The react-three-fiber scene. Loaded with next/dynamic (ssr: false) from TwinView. Props change rarely (selection, layers, camera commands);
// live telemetry arrives through the mutable `store` and is applied per animation frame, never through React state.
import { Canvas } from "@react-three/fiber";
import { memo, useEffect, useMemo, useState, type MutableRefObject } from "react";
import { PRESETS, dimsOf, isMachine, layerY, type Layers, type TwinAsset, type TwinLink } from "./model";
import { ItNode, MachineNode } from "./scene/AssetNodes";
import { Bridge, CameraRig, Controls, LabelProjector, type CamCmd } from "./scene/CameraRig";
import { Floor } from "./scene/Floor";
import { Links } from "./scene/Links";
import { SharedProvider } from "./scene/shared";
import type { StoreRef } from "./scene/store";

export interface SceneProps {
  assets: TwinAsset[];
  links: TwinLink[];
  store: StoreRef;
  layers: Layers;
  labelEls: MutableRefObject<Map<string, HTMLElement>>;
  camCmd: CamCmd | null;
  initialPreset: string;
  reduced: boolean;
  onSelect: (id: string | null) => void;
  onHover: (id: string | null) => void;
  onFail: (reason: string) => void;
}

function TwinScene({ assets, links, store, layers, labelEls, camCmd, initialPreset, reduced, onSelect, onHover, onFail }: SceneProps) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const f = () => setVisible(document.visibilityState !== "hidden");
    f();
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, []);
  // render loop policy: pause entirely while the tab is hidden; with reduced motion only render on demand (state change / camera move)
  const frameloop = !visible ? "never" : reduced ? "demand" : "always";
  useEffect(() => {
    if (visible) store.current.invalidate();
  }, [visible, store, frameloop]);

  const anchors = useMemo(() => {
    const m = new Map<string, [number, number, number]>();
    assets.forEach((a) => m.set(a.id, isMachine(a) ? [a.pos[0], dimsOf(a)[1] + 0.5, a.pos[1]] : [a.pos[0], layerY(a) + 1.0, a.pos[1]]));
    return m;
  }, [assets]);
  const machines = useMemo(() => assets.filter(isMachine), [assets]);
  const others = useMemo(() => assets.filter((a) => !isMachine(a)), [assets]);
  const preset = PRESETS.find((p) => p.key === initialPreset) ?? PRESETS[0];

  return (
    <Canvas
      frameloop={frameloop}
      dpr={[1, 1.5]}
      flat
      camera={{ position: preset.pos, fov: 40, near: 0.5, far: 500 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onPointerMissed={() => onSelect(null)}
    >
      <color attach="background" args={["#080d18"]} />
      <fog attach="fog" args={["#080d18", 170, 360]} />
      <hemisphereLight args={["#c3d4f5", "#0c1426", 1.25]} />
      <directionalLight position={[-16, 28, 20]} intensity={2.1} color="#ffffff" />
      <directionalLight position={[24, 14, -18]} intensity={0.7} color="#8fb0ff" />
      <SharedProvider>
        <Floor assets={assets} labels={layers.labels} network={layers.network} />
        <Links assets={assets} links={links} store={store} />
        {machines.map((a) => (
          <MachineNode key={a.id} asset={a} store={store} onHover={onHover} onSelect={onSelect} />
        ))}
        {others.map((a) => (
          <ItNode key={a.id} asset={a} store={store} onHover={onHover} onSelect={onSelect} />
        ))}
      </SharedProvider>
      <Controls initialTarget={preset.target} />
      <CameraRig cmd={camCmd} initial={preset} store={store} />
      <LabelProjector anchors={anchors} els={labelEls} />
      <Bridge store={store} onFail={onFail} />
    </Canvas>
  );
}
export default memo(TwinScene);
