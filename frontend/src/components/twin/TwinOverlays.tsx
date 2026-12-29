"use client";
// DOM overlays on top of the plant view: toolbar, legend, scenario banner, hover tooltip, permanent "Simulated plant" label, asset labels.
import { Box, ChevronDown, ChevronUp, FlaskConical, Layers as LayersIcon, List, Map as MapIcon } from "lucide-react";
import { forwardRef, useState, type MutableRefObject } from "react";
import type { FrameAsset, LiveScenario } from "@/lib/live";
import { cn, fmtNum } from "@/lib/format";
import {
  INCIDENT_COLOR, PRESETS, PROFILE_LABEL, RELATIONS, SECURITY_COLOR, SHAPE_INFO, TONE_COLOR, TONE_LABEL, heatCss, isMachine, shapeOf,
  type Layers, type Shape, type Tone, type TwinAsset, type Vis,
} from "./model";

// ------------------------------------------------------------------------------------------------ toolbar
const LAYER_DEFS: { key: keyof Layers; label: string; hint: string }[] = [
  { key: "operations", label: "Operations", hint: "Machine models and process links (coolant, air, material flow)" },
  { key: "network", label: "Network links", hint: "Control and network links between PLCs, switches, gateway and cloud" },
  { key: "labels", label: "Labels", hint: "Asset IDs and zone names" },
  { key: "security", label: "Security overlay", hint: "Violet rings for assets with recent security events and highlighted network paths" },
  { key: "heat", label: "Heat colouring", hint: "Colour machines by temperature rise relative to rated rise" },
];

export function Toolbar(p: {
  mode: "3d" | "2d";
  canSwitch3d: boolean;
  preset: string;
  onPreset: (k: string) => void;
  layers: Layers;
  onLayers: (l: Layers) => void;
  onMode: (m: "3d" | "2d") => void;
  onAssets: () => void;
}) {
  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2" role="toolbar" aria-label="Digital twin controls">
      {p.mode === "3d" && (
        <div role="group" aria-label="Camera presets" className="flex max-w-full gap-1 overflow-x-auto rounded-lg bg-ink-900 p-1">
          {PRESETS.map((c) => (
            <button key={c.key} onClick={() => p.onPreset(c.key)} aria-pressed={p.preset === c.key} className={cn("shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-xs transition", p.preset === c.key ? "bg-ink-700 text-white" : "text-slate-400 hover:text-white")}>
              {c.label}
            </button>
          ))}
        </div>
      )}
      <div role="group" aria-label="Layers" className="flex flex-wrap items-center gap-1">
        <LayersIcon size={14} className="mr-0.5 text-slate-500" aria-hidden="true" />
        {LAYER_DEFS.map((l) => (
          <button
            key={l.key} role="switch" aria-checked={p.layers[l.key]} title={l.hint} onClick={() => p.onLayers({ ...p.layers, [l.key]: !p.layers[l.key] })}
            className={cn("whitespace-nowrap rounded-full px-2 py-1 text-xs ring-1 ring-inset transition", p.layers[l.key] ? (l.key === "security" ? "bg-violet-500/15 text-violet-200 ring-violet-400/40" : "bg-brand-500/15 text-sky-200 ring-brand-400/40") : "text-slate-500 ring-ink-600 hover:text-slate-300")}
          >
            <span aria-hidden="true" className="mr-1">{p.layers[l.key] ? "●" : "○"}</span>{l.label}
          </button>
        ))}
      </div>
      <div className="ml-auto flex items-center gap-1.5">
        <button onClick={p.onAssets} className="inline-flex items-center gap-1.5 rounded-lg bg-ink-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-ink-700 lg:hidden"><List size={13} /> Assets</button>
        {p.mode === "3d" ? (
          <button onClick={() => p.onMode("2d")} className="inline-flex items-center gap-1.5 rounded-lg bg-ink-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-ink-700" title="Switch to the 2D floor plan"><MapIcon size={13} /> 2D plan</button>
        ) : (
          <button onClick={() => p.onMode("3d")} disabled={!p.canSwitch3d} className="inline-flex items-center gap-1.5 rounded-lg bg-ink-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-ink-700 disabled:cursor-not-allowed disabled:opacity-50" title={p.canSwitch3d ? "Switch to the 3D view" : "WebGL is not available in this browser"}><Box size={13} /> 3D view</button>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ legend
const SHAPE_ORDER: Shape[] = ["plc", "switch", "firewall", "gateway", "hmi", "historian", "cloud_hub", "cloud_db", "cloud_ml"];

export function Legend({ heat }: { heat: boolean }) {
  const [open, setOpen] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 1700px) and (min-height: 900px)").matches);
  const tones: [Tone, string][] = [
    ["ok", "Normal"], ["warn", "Watch: elevated failure risk, rising anomaly or maintenance due"], ["alarm", "Anomaly alarm (pulsing halo)"], ["warming", "Warming up, not scored yet"], ["idle", "Idle / stopped / maintenance (dimmed)"],
  ];
  const H = ({ children }: { children: string }) => <h4 className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">{children}</h4>;
  return (
    <div className={cn("pointer-events-auto absolute right-2 z-10 text-xs", open ? "bottom-2 w-[min(31rem,calc(100%-1rem))]" : "bottom-2 w-auto")}>
      <div className="overflow-hidden rounded-xl border border-ink-700/80 bg-ink-950/85 shadow-lg backdrop-blur">
        <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left font-medium text-slate-200 hover:bg-ink-900">
          <span>Legend</span>
          {!open && (
            <span className="hidden items-center gap-2.5 font-normal text-slate-400 sm:flex" aria-hidden="true">
              {(["ok", "warn", "alarm", "warming", "idle"] as Tone[]).map((t) => (
                <span key={t} className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: TONE_COLOR[t] }} />{t === "idle" ? "idle" : t === "warming" ? "warming up" : TONE_LABEL[t].toLowerCase()}</span>
              ))}
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full ring-2 ring-violet-400" />security</span>
            </span>
          )}
          {open ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
        </button>
        {open && (
          <div className="grid max-h-[min(55vh,26rem)] grid-cols-1 gap-x-4 gap-y-3 overflow-y-auto border-t border-ink-700/70 px-3 py-2.5 text-slate-300 sm:grid-cols-2">
            <div className="space-y-3">
              <section aria-label="Machine state">
                <H>Machine state</H>
                <ul className="space-y-1">
                  {tones.map(([t, label]) => (
                    <li key={t} className="flex items-start gap-2"><span aria-hidden="true" className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: TONE_COLOR[t] }} />{label}</li>
                  ))}
                </ul>
                {heat && (
                  <div className="mt-2">
                    <div className="h-2 rounded" style={{ background: `linear-gradient(90deg, ${[0, 0.55, 1, 1.5, 2.2].map(heatCss).join(",")})` }} />
                    <div className="mt-0.5 flex justify-between text-[10px] text-slate-500"><span>cold</span><span>rated rise</span><span>hot</span></div>
                    <p className="mt-1 text-[10px] leading-snug text-slate-500">Heat = temperature rise above ambient relative to the machine&apos;s rated rise.</p>
                  </div>
                )}
              </section>
              <section aria-label="Overlays">
                <H>Overlays</H>
                <ul className="space-y-1">
                  <li className="flex items-start gap-2"><span aria-hidden="true" className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ boxShadow: `0 0 0 2px ${SECURITY_COLOR}` }} />Violet ring: recent security events on the asset (opacity = level)</li>
                  <li className="flex items-start gap-2"><span aria-hidden="true" className="mt-0.5 h-0 w-0 shrink-0 border-x-[6px] border-t-[10px] border-x-transparent" style={{ borderTopColor: INCIDENT_COLOR }} />Marker above asset: affected by an open incident</li>
                  <li className="flex items-start gap-2"><span aria-hidden="true" className="mt-1.5 h-0.5 w-5 shrink-0" style={{ background: `repeating-linear-gradient(90deg, ${SECURITY_COLOR} 0 5px, transparent 5px 8px)` }} />Moving violet link: control/network path from a security-affected asset to an abnormal machine (topology only, not proof of cause)</li>
                </ul>
              </section>
            </div>
            <div className="space-y-3">
              <section aria-label="Links">
                <H>Links</H>
                <ul className="grid grid-cols-1 gap-1">
                  {Object.entries(RELATIONS).map(([k, r]) => (
                    <li key={k} className="flex items-center gap-2" title={r.hint}>
                      <svg width="28" height="8" aria-hidden="true" className="shrink-0"><line x1="1" y1="4" x2="27" y2="4" stroke={r.color} strokeWidth={Math.min(3.5, r.width + 0.6)} strokeDasharray={r.dash ? `${r.dash[0] * 6} ${r.dash[1] * 6}` : undefined} /></svg>
                      <span>{r.label}</span>
                      {r.physical && <span className="text-[10px] text-slate-500">(physical)</span>}
                    </li>
                  ))}
                </ul>
              </section>
              <section aria-label="IT and OT nodes">
                <H>Raised IT / OT layer</H>
                <ul className="grid grid-cols-2 gap-x-2 gap-y-1">
                  {SHAPE_ORDER.map((s) => (
                    <li key={s} className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: SHAPE_INFO[s].color }} />{SHAPE_INFO[s].label}</li>
                  ))}
                </ul>
              </section>
            </div>
            <p className="text-[10px] leading-snug text-slate-500 sm:col-span-2">Motion follows the data: belt speed, arm swing and rotation follow rpm, shake follows vibration. All values are simulated.</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ labels
export const SimLabel = ({ className }: { className?: string }) => (
  <div className={cn("pointer-events-none absolute bottom-2 left-3 z-10 select-none text-[11px] font-medium tracking-wide text-amber-300/75", className)}>
    <span aria-hidden="true" className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-amber-400/80 align-middle" />Simulated plant
    <span className="ml-1.5 hidden font-normal text-slate-500 sm:inline">· not a real facility</span>
  </div>
);

export function AssetLabels({ assets, vis, selected, els }: { assets: TwinAsset[]; vis: Map<string, Vis>; selected: string | null; els: MutableRefObject<Map<string, HTMLElement>> }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden" aria-hidden="true">
      {assets.map((a) => {
        const v = vis.get(a.id);
        const m = isMachine(a);
        const sec = (v?.sec ?? 0) >= 0.05;
        return (
          <span
            key={a.id}
            ref={(el) => {
              if (el) els.current.set(a.id, el);
              else els.current.delete(a.id);
            }}
            style={{ visibility: "hidden" }}
            className="absolute left-0 top-0 will-change-transform"
          >
            <span className={cn("-translate-x-1/2 -translate-y-full inline-flex items-center gap-1 whitespace-nowrap rounded bg-ink-950/80 px-1.5 py-0.5 font-mono text-[10px] leading-none ring-1 ring-inset", !m && selected !== a.id && "max-sm:hidden", selected === a.id ? "text-white ring-white/70" : sec ? "text-violet-200 ring-violet-400/50" : "text-slate-300 ring-ink-600/70")}>
              {m ? <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: TONE_COLOR[v?.tone ?? "offline"] }} /> : <span className="inline-block h-1.5 w-1.5 rounded-sm" style={{ background: SHAPE_INFO[shapeOf(a)].color }} />}
              {a.id}
              {v?.incident && <span className="text-sky-200">!</span>}
            </span>
          </span>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ scenario banner
export function ScenarioBanner({ scenarios, names, inline }: { scenarios: LiveScenario[]; names: Record<string, { name: string; category: string }>; inline?: boolean }) {
  if (!scenarios.length) return null;
  return (
    <div className={cn("pointer-events-none z-10 flex flex-col items-center gap-1 px-2", inline ? "shrink-0 pt-2" : "absolute inset-x-0 top-2")} role="status" aria-live="polite">
      {scenarios.map((s) => {
        const meta = names[s.key];
        const sec = meta ? meta.category !== "operational" : /plc|brute|exfil|cloud/.test(s.key);
        return (
          <div key={s.id} className={cn("flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-full px-3 py-1 text-xs shadow-lg ring-1 ring-inset backdrop-blur", sec ? "bg-violet-950/80 text-violet-100 ring-violet-400/50" : "bg-amber-950/80 text-amber-100 ring-amber-400/50")}>
            <FlaskConical size={13} aria-hidden="true" />
            <span className="font-semibold uppercase tracking-wide">Simulated scenario running</span>
            <span>{meta?.name ?? s.key.replace(/_/g, " ")}</span>
            {s.asset_id && <span className="font-mono">· {s.asset_id}</span>}
            <span className="tabular-nums opacity-80">· {Math.round(s.elapsed_s)} / {Math.round(s.duration_s)} s</span>
          </div>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ tooltip
export const Tooltip = forwardRef<HTMLDivElement, { asset: TwinAsset | null; vis: Vis | undefined; live: FrameAsset | undefined }>(function Tooltip({ asset, vis, live }, ref) {
  return (
    <div ref={ref} className="pointer-events-none absolute left-0 top-0 z-20" style={{ visibility: asset ? "visible" : "hidden" }} role="tooltip">
      {asset && (
        <div className="w-56 rounded-lg border border-ink-600 bg-ink-950/95 px-3 py-2 text-xs shadow-xl">
          <div className="flex items-center gap-2">
            {isMachine(asset) ? <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: TONE_COLOR[vis?.tone ?? "offline"] }} /> : <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: SHAPE_INFO[shapeOf(asset)].color }} />}
            <span className="font-mono font-semibold text-white">{asset.id}</span>
            <span className="ml-auto text-[10px] text-slate-400">{asset.zone}</span>
          </div>
          <div className="mt-0.5 text-slate-300">{asset.name}</div>
          {isMachine(asset) ? (
            <div className="mt-1.5 space-y-0.5 text-slate-400">
              <div>{PROFILE_LABEL[asset.profile ?? ""] ?? asset.kind} · <span className="text-slate-200">{vis?.tone === "warming" ? "warming up" : vis ? TONE_LABEL[vis.tone].toLowerCase() : "no data"}</span></div>
              {live && <div className="tabular-nums">{fmtNum(live.temperature_c)} °C · {fmtNum(live.vibration_mms, 2)} mm/s · {fmtNum(live.rpm, 0)} rpm</div>}
            </div>
          ) : (
            <div className="mt-1.5 text-slate-400">{SHAPE_INFO[shapeOf(asset)].label}</div>
          )}
          {(vis?.sec ?? 0) >= 0.02 && <div className="mt-0.5 text-violet-300">security level {Math.round((vis?.sec ?? 0) * 100)}%</div>}
          {vis?.incident && <div className="mt-0.5 text-sky-200">affected by an open incident</div>}
          <div className="mt-1 text-[10px] text-slate-500">Click for details</div>
        </div>
      )}
    </div>
  );
});
