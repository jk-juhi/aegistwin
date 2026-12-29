// Mutable per-scene store: written once per telemetry frame (1 Hz) from React, read every animation frame by the scene (no React state churn).
import type { MutableRefObject } from "react";
import type { Layers, LinkMark, Vis } from "../model";

export interface TwinStore {
  vis: Map<string, Vis>;
  marks: Map<number, LinkMark>;
  selected: string | null;
  hover: string | null;
  layers: Layers;
  reduced: boolean;
  /** set by the scene once the canvas exists; no-op before */
  invalidate: () => void;
}
export const newStore = (): TwinStore => ({
  vis: new Map(), marks: new Map(), selected: null, hover: null, reduced: false,
  layers: { operations: true, network: true, labels: true, security: true, heat: false }, invalidate: () => undefined,
});
export type StoreRef = MutableRefObject<TwinStore>;
export const noRaycast = () => null;
