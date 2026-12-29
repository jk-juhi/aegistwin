"use client";
// Digital twin page body: data, derived state, 3D scene (dynamic, client-only) or 2D fallback, overlays and the asset panel.
import { ChevronDown } from "lucide-react";
import dynamic from "next/dynamic";
import { Component, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Button, Empty, ErrorBox, PageHeader, Spinner } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/format";
import { useLive, type FrameAsset } from "@/lib/live";
import { DEFAULT_LAYERS, deriveState, isMachine, layerY, liveFromSummary, presetOf, type Layers } from "./model";
import type { CamCmd, CamInput } from "./scene/CameraRig";
import { newStore, type TwinStore } from "./scene/store";
import { AssetLabels, Legend, ScenarioBanner, SimLabel, Toolbar, Tooltip } from "./TwinOverlays";
import { AssetDetail, AssetList, type PanelData } from "./TwinPanel";
import { TwinFallback } from "./TwinFallback";
import { useIncidentAssets, useScenarioNames, useTopology } from "./useTwinData";

const TwinScene = dynamic(() => import("./TwinScene"), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center"><Spinner label="Loading 3D scene…" /></div>,
});

class SceneBoundary extends Component<{ children: ReactNode; onError: (m: string) => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: Error) {
    this.props.onError(`The 3D scene failed to start (${e.message}).`);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl2") || c.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setR(mq.matches);
    const f = () => setR(mq.matches);
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  return r;
}

export function TwinView() {
  const live = useLive();
  const frame = live.frame;
  const topo = useTopology();
  const inc = useIncidentAssets();
  const scenarioNames = useScenarioNames();
  const reduced = useReducedMotion();

  const [store] = useState<{ current: TwinStore }>(() => ({ current: newStore() }));
  const labelEls = useRef(new Map<string, HTMLElement>());
  const wrapRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);

  const [mode, setMode] = useState<"pending" | "3d" | "2d">("pending");
  const [why2d, setWhy2d] = useState<string | null>(null);
  const [canGl, setCanGl] = useState(true);
  const [glKey, setGlKey] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [layers, setLayers] = useState<Layers>(DEFAULT_LAYERS);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [camCmd, setCamCmd] = useState<CamCmd | null>(null);
  const [preset, setPreset] = useState("overview");
  const [initialPreset, setInitialPreset] = useState("overview");
  const nonce = useRef(0);

  // ---- initial mode and deep-link flags (?fallback=1, ?select=ID, ?preset=machining, ?heat=1)
  const deep = useRef<{ select: string | null }>({ select: null });
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const gl = webglAvailable();
    setCanGl(gl);
    if (q.get("fallback") === "1") {
      setMode("2d");
      setWhy2d("2D plan requested (?fallback=1).");
    } else if (!gl) {
      setMode("2d");
      setWhy2d("WebGL is not available in this browser, so the 2D floor plan is shown. It uses the same live data.");
    } else setMode("3d");
    const pr = q.get("preset");
    if (pr) {
      setPreset(presetOf(pr).key);
      setInitialPreset(presetOf(pr).key);
    }
    if (q.get("heat") === "1") setLayers((l) => ({ ...l, heat: true }));
    deep.current.select = q.get("select");
  }, []);

  const assets = topo.assets;
  const staticAssets = topo.staticAssets;
  const links = topo.links;
  const byId = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);

  const twin = useMemo(() => deriveState(assets, links, frame, inc.incidents, selected), [assets, links, frame, inc.incidents, selected]);
  const liveMap = useMemo(() => {
    const m = new Map<string, FrameAsset>();
    assets.forEach((a) => {
      const f = liveFromSummary(a);
      if (f) m.set(a.id, f);
    });
    frame?.assets.forEach((f) => m.set(f.asset_id, f));
    return m;
  }, [assets, frame]);

  // push the 1 Hz state into the render loop's store (no React state in the animation path)
  useEffect(() => {
    const s = store.current;
    s.vis = twin.vis;
    s.marks = twin.marks;
    s.selected = selected;
    s.layers = layers;
    s.reduced = reduced;
    s.invalidate();
  }, [store, twin, selected, layers, reduced]);

  const move = useCallback((cmd: CamInput) => setCamCmd({ ...cmd, nonce: ++nonce.current }), []);
  const onSelect = useCallback((id: string | null) => {
    setSelected(id);
    setSheetOpen(id !== null);
  }, []);
  const onHover = useCallback(
    (id: string | null) => {
      store.current.hover = id;
      store.current.invalidate();
      setHover(id);
    },
    [store],
  );
  const onFocus = useCallback(
    (id: string) => {
      const a = byId.get(id);
      if (!a) return;
      move({ kind: "focus", target: [a.pos[0], isMachine(a) ? 1.2 : layerY(a), a.pos[1]] });
    },
    [byId, move],
  );
  const choose = useCallback(
    (id: string) => {
      setSelected(id);
      setSheetOpen(true);
      if (mode === "3d") onFocus(id);
    },
    [mode, onFocus],
  );
  const onPreset = useCallback(
    (k: string) => {
      const p = presetOf(k);
      setPreset(p.key);
      move({ kind: "preset", pos: p.pos, target: p.target });
    },
    [move],
  );
  const fail = useCallback((reason: string) => {
    setMode("2d");
    setWhy2d(`${reason} Showing the 2D floor plan instead.`);
  }, []);

  useEffect(() => {
    const id = deep.current.select;
    if (id && byId.has(id)) {
      deep.current.select = null;
      setSelected(id);
      setSheetOpen(true);
    }
  }, [byId]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === "Escape") onSelect(null);
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [onSelect]);

  // tooltip follows the pointer without React re-renders
  const onPointerMove = useCallback((e: ReactPointerEvent) => {
    const w = wrapRef.current, t = tipRef.current;
    if (!w || !t) return;
    const r = w.getBoundingClientRect();
    const x = Math.min(e.clientX - r.left + 14, r.width - 236);
    const y = Math.min(e.clientY - r.top + 16, r.height - 130);
    t.style.transform = `translate(${Math.max(4, x)}px, ${Math.max(4, y)}px)`;
  }, []);

  // ---- states
  if (topo.loading && !topo.data) return <div><PageHeader title="Digital Twin" /><Spinner label="Loading plant topology…" /></div>;
  if (topo.error && !topo.data) {
    const forbidden = topo.error instanceof ApiError && topo.error.status === 403;
    return (
      <div>
        <PageHeader title="Digital Twin" />
        {forbidden ? <Empty>Your role cannot view the digital twin. It needs the <code>read:ops</code> permission.</Empty> : <ErrorBox error={topo.error} retry={topo.reload} />}
      </div>
    );
  }
  if (!assets.length) return <div><PageHeader title="Digital Twin" /><Empty>The backend returned no assets.</Empty></div>;

  const selAsset = selected ? byId.get(selected) ?? null : null;
  const hoverAsset = hover ? byId.get(hover) ?? null : null;
  const panel: PanelData = {
    assets, links, vis: twin.vis, live: liveMap, incidents: inc.incidents, incidentDetail: inc.detail,
    scenarioAsset: new Set(twin.scenarios.map((s) => s.asset_id).filter((x): x is string => !!x)),
  };
  const feed = live.status === "open" && frame ? "Live feed connected (1 Hz)" : live.status === "connecting" ? "Connecting to live feed…" : frame ? "Live feed lost, showing last frame" : "Live feed offline, showing last REST snapshot";
  const H = "h-[calc(100dvh-13.5rem)] min-h-[440px]";

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-white">Digital Twin</h1>
          <p className="text-xs text-slate-400"><span className="max-sm:hidden">Live view of the simulated plant: machines on the floor, the IT/OT layer raised above. </span>Every asset, value and event is simulated.</p>
        </div>
        <span className={cn("text-xs", live.status === "open" && frame ? "text-emerald-300" : "text-amber-300")}>{feed}</span>
      </div>
      {inc.forbidden && <p className="mb-2 text-xs text-slate-500">Your role cannot read incidents, so incident highlights are hidden.</p>}
      <Toolbar
        mode={mode === "2d" ? "2d" : "3d"} canSwitch3d={canGl} preset={preset} onPreset={onPreset} layers={layers} onLayers={setLayers}
        onMode={(m) => {
          setMode(m);
          setWhy2d(null);
          if (m === "3d") setGlKey((k) => k + 1);
        }}
        onAssets={() => setSheetOpen((o) => !o)}
      />
      {why2d && <p role="status" className="mb-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">{why2d}</p>}
      <div className="flex flex-col gap-3 lg:flex-row">
        <div
          ref={wrapRef} onPointerMove={onPointerMove}
          className={cn("relative min-w-0 shrink-0 overflow-hidden rounded-xl lg:shrink lg:flex-1 border border-ink-700/70 bg-[radial-gradient(ellipse_at_50%_30%,#0f1a30,#070b14_70%)]", H)}
          style={{ cursor: hover ? "pointer" : undefined }}
        >
          {mode === "3d" && (
            <SceneBoundary key={glKey} onError={fail}>
              <TwinScene
                assets={staticAssets} links={links} store={store} layers={layers} labelEls={labelEls} camCmd={camCmd} initialPreset={initialPreset} reduced={reduced}
                onSelect={onSelect} onHover={onHover} onFail={fail}
              />
            </SceneBoundary>
          )}
          {mode === "2d" && (
            <div className="absolute inset-0 flex flex-col">
              <ScenarioBanner scenarios={twin.scenarios} names={scenarioNames} inline />
              <div className="min-h-0 flex-1">
                <TwinFallback assets={assets} links={links} state={twin} selected={selected} layers={layers} reduced={reduced} onSelect={onSelect} onHover={onHover} />
              </div>
            </div>
          )}
          {mode === "3d" && layers.labels && <AssetLabels assets={assets} vis={twin.vis} selected={selected} els={labelEls} />}
          {mode === "3d" && <ScenarioBanner scenarios={twin.scenarios} names={scenarioNames} />}
          <Legend heat={layers.heat} />
          <SimLabel />
          <Tooltip ref={tipRef} asset={hoverAsset} vis={hover ? twin.vis.get(hover) : undefined} live={hover ? liveMap.get(hover) : undefined} />
        </div>

        <aside
          aria-label="Asset panel"
          className={cn(
            "z-40 flex flex-col overflow-hidden border-ink-700/70 bg-ink-900 shadow-2xl",
            "max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:max-h-[62dvh] max-lg:rounded-t-2xl max-lg:border-t",
            "lg:relative lg:z-auto lg:h-[calc(100dvh-13.5rem)] lg:min-h-[440px] lg:w-[22rem] lg:shrink-0 lg:rounded-xl lg:border lg:bg-ink-850/80 lg:shadow-none",
            !sheetOpen && "max-lg:hidden",
          )}
        >
          <div className="flex items-center justify-between border-b border-ink-700/60 px-4 py-2 lg:hidden">
            <span className="mx-auto h-1 w-10 rounded-full bg-ink-600" aria-hidden="true" />
            <Button variant="ghost" size="sm" onClick={() => setSheetOpen(false)} aria-label="Hide panel" className="absolute right-2 top-1.5"><ChevronDown size={16} /> Hide</Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {selAsset ? <AssetDetail asset={selAsset} data={panel} onSelect={choose} onClose={() => onSelect(null)} onFocus={onFocus} /> : <AssetList data={panel} selected={selected} onSelect={choose} />}
          </div>
        </aside>
      </div>
      <p className="mt-2 text-[11px] text-slate-500">
        Simulated data only. Link highlighting shows topological reachability between assets, not evidence that one event caused another. Heat colouring uses temperature rise above ambient relative to each machine&apos;s rated rise.
      </p>
    </div>
  );
}
