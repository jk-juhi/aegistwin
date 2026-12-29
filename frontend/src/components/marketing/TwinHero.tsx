"use client";
import dynamic from "next/dynamic";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { SimBadge } from "@/components/ui";
import { cn } from "@/lib/format";
import { TwinFallback } from "./TwinFallback";

// three.js is only fetched after first paint, only when WebGL works and motion is allowed (see effect below).
const TwinScene = dynamic(() => import("./TwinScene"), { ssr: false });

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl2") || c.getContext("webgl")) as WebGLRenderingContext | WebGL2RenderingContext | null;
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

class SceneBoundary extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}

const Legend = () => (
  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-400" aria-label="Legend">
    <li className="flex items-center gap-1.5"><span className="h-1.5 w-3 rounded-full bg-sky-400" aria-hidden="true" />Machines and telemetry</li>
    <li className="flex items-center gap-1.5"><span className="h-1.5 w-3 rounded-full bg-violet-400" aria-hidden="true" />Controllers, OT network, cloud</li>
    <li className="flex items-center gap-1.5"><span className="h-1.5 w-3 rounded-full bg-amber-400" aria-hidden="true" />Machine flagged and linked</li>
  </ul>
);

export function TwinHero({ className }: { className?: string }) {
  const [mode, setMode] = useState<"pending" | "static" | "webgl">("pending");
  const [ready, setReady] = useState(false);
  const [visible, setVisible] = useState(true);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduce.matches || !webglAvailable()) { setMode("static"); return; }
    const t = window.setTimeout(() => setMode("webgl"), 350); // let the first paint / LCP happen before loading three.js
    const onChange = () => { if (reduce.matches) { setMode("static"); setReady(false); } };
    reduce.addEventListener("change", onChange);
    return () => { window.clearTimeout(t); reduce.removeEventListener("change", onChange); };
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const fail = () => { setMode("static"); setReady(false); };

  return (
    <figure className={cn("m-0", className)}>
      <div ref={box} className="relative h-[300px] overflow-hidden rounded-2xl border border-ink-700/70 bg-gradient-to-b from-ink-900 to-ink-950 shadow-2xl shadow-sky-950/40 sm:h-[400px] lg:h-[460px]">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_40%,rgba(56,189,248,0.10),transparent_65%)]" aria-hidden="true" />
        <TwinFallback className={cn("absolute inset-0 h-full w-full transition-opacity duration-700", ready ? "opacity-0" : "opacity-100")} />
        {mode === "webgl" && (
          <div className={cn("absolute inset-0 transition-opacity duration-700", ready ? "opacity-100" : "opacity-0")}>
            <SceneBoundary onFail={fail}>
              <TwinScene active={visible} onReady={() => setReady(true)} onLost={fail} />
            </SceneBoundary>
          </div>
        )}
        <div className="absolute left-3 top-3"><SimBadge /></div>
      </div>
      <figcaption className="mt-3 space-y-1.5">
        <Legend />
        <p className="text-xs text-slate-500">Illustrative view of the simulated plant. It shows no live data and no real facility.</p>
      </figcaption>
    </figure>
  );
}
