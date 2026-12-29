"use client";
// Side panel (desktop) / bottom sheet (mobile) of the digital twin: asset list + plant summary when nothing is selected, asset detail otherwise.
import { Crosshair, X } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { AlarmDot, RiskBadge, StatusPill } from "@/components/asset";
import { Badge, Button, HealthBar, LinkButton, SeverityBadge } from "@/components/ui";
import type { FrameAsset } from "@/lib/live";
import { cn, fmtNum, fmtPct } from "@/lib/format";
import { PROFILE_LABEL, SHAPE_INFO, TONE_COLOR, TONE_LABEL, isMachine, neighboursOf, relOf, shapeOf, type IncidentAffect, type Tone, type TwinAsset, type TwinLink, type Vis } from "./model";

export interface PanelData {
  assets: TwinAsset[];
  links: TwinLink[];
  vis: Map<string, Vis>;
  live: Map<string, FrameAsset>;
  incidents: IncidentAffect[];
  incidentDetail: boolean;
  scenarioAsset: Set<string>;
}

const Dot = ({ tone, className }: { tone: Tone; className?: string }) => (
  <span aria-hidden="true" className={cn("inline-block h-2.5 w-2.5 shrink-0 rounded-full", className)} style={{ background: TONE_COLOR[tone], opacity: tone === "idle" || tone === "offline" ? 0.7 : 1 }} />
);

function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="border-t border-ink-700/60 px-4 py-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

function Dev({ ratio }: { ratio: number | null }) {
  if (ratio === null || !Number.isFinite(ratio)) return <span className="text-slate-500">–</span>;
  const pct = Math.round((ratio - 1) * 100);
  const abs = Math.abs(pct);
  const cls = abs >= 60 ? "text-rose-300" : abs >= 25 ? "text-amber-300" : "text-slate-400";
  return <span className={cn("tabular-nums", cls)}>{pct > 0 ? "+" : ""}{pct}%</span>;
}

interface Row { label: string; value: string; rated: string; ratio: number | null }
function liveRows(a: TwinAsset, f: FrameAsset): Row[] {
  const r = a.rated ?? {};
  const ambient = a.reading?.ambient_temp_c;
  const rise = ambient !== undefined ? f.temperature_c - ambient : null;
  const q = (v: number, rated: number | undefined) => (rated ? v / rated : null);
  return [
    { label: "Temperature", value: `${fmtNum(f.temperature_c)} °C`, rated: r.rated_temp_rise_c !== undefined ? `rise ${rise === null ? "–" : fmtNum(rise)} / ${fmtNum(r.rated_temp_rise_c, 0)} °C` : "–", ratio: rise === null ? null : q(rise, r.rated_temp_rise_c) },
    { label: "Vibration", value: `${fmtNum(f.vibration_mms, 2)} mm/s`, rated: r.rated_vibration_mms !== undefined ? `${fmtNum(r.rated_vibration_mms, 1)}` : "–", ratio: q(f.vibration_mms, r.rated_vibration_mms) },
    { label: "Pressure", value: `${fmtNum(f.pressure_bar, 2)} bar`, rated: r.rated_pressure_bar !== undefined ? `${fmtNum(r.rated_pressure_bar, 1)}` : "–", ratio: q(f.pressure_bar, r.rated_pressure_bar) },
    { label: "Speed", value: `${fmtNum(f.rpm, 0)} rpm`, rated: r.rated_rpm !== undefined ? `${fmtNum(r.rated_rpm, 0)}` : "–", ratio: f.status === "running" ? q(f.rpm, r.rated_rpm) : null },
    { label: "Torque", value: `${fmtNum(f.torque_nm)} Nm`, rated: r.rated_torque_nm !== undefined ? `${fmtNum(r.rated_torque_nm, 0)}` : "–", ratio: f.status === "running" ? q(f.torque_nm, r.rated_torque_nm) : null },
    { label: "Energy", value: `${fmtNum(f.energy_kw)} kW`, rated: r.rated_energy_kw !== undefined ? `${fmtNum(r.rated_energy_kw, 1)}` : "–", ratio: q(f.energy_kw, r.rated_energy_kw) },
  ];
}

export function AssetDetail({ asset, data, onSelect, onClose, onFocus }: { asset: TwinAsset; data: PanelData; onSelect: (id: string) => void; onClose: () => void; onFocus: (id: string) => void }) {
  const vis = data.vis.get(asset.id);
  const f = data.live.get(asset.id);
  const machine = isMachine(asset);
  const byId = new Map(data.assets.map((a) => [a.id, a]));
  const neighbours = neighboursOf(asset.id, data.links);
  const incidents = data.incidents.filter((i) => i.assets.includes(asset.id));
  const tone: Tone = vis?.tone ?? "offline";
  const shape = shapeOf(asset);
  const sec = vis?.sec ?? 0;
  const inScenario = data.scenarioAsset.has(asset.id);
  return (
    <div>
      <header className="flex items-start gap-2 px-4 pb-3 pt-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Dot tone={machine ? tone : "offline"} className={machine ? "" : "hidden"} />
            <span className="font-mono text-sm font-semibold text-white">{asset.id}</span>
          </div>
          <h2 className="mt-0.5 text-sm text-slate-200">{asset.name}</h2>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge>{asset.zone}</Badge>
            <Badge>{machine ? PROFILE_LABEL[asset.profile ?? ""] ?? asset.kind : SHAPE_INFO[shape].label}</Badge>
            <span title="Business criticality used in risk weighting (1 low – 5 critical)"><Badge>criticality {asset.criticality}/5</Badge></span>
            {inScenario && <Badge tone="brand">scenario target</Badge>}
          </div>
        </div>
        <button onClick={onClose} aria-label="Close asset details" className="rounded-lg p-1.5 text-slate-400 hover:bg-ink-800 hover:text-white">
          <X size={16} />
        </button>
      </header>

      {machine ? (
        <>
          <Section title="Status">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill status={f?.status} warmingUp={f?.warming_up} />
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                <AlarmDot active={!!f?.alarm} />
                {f?.alarm ? "anomaly alarm active" : "no anomaly alarm"}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ink-900 px-2 py-0.5 text-[11px] font-medium text-slate-200 ring-1 ring-inset ring-ink-600"><Dot tone={tone} />{TONE_LABEL[tone]}</span>
            </div>
            {f?.warming_up && <p className="mt-2 text-xs text-slate-400">Warming up: the engine deliberately does not score this machine for ~20 s after start-up, so no anomaly score or alarm is shown yet.</p>}
            {f && f.maintenance_status !== "ok" && <p className="mt-2 text-xs text-slate-400">Maintenance status: <b className="text-slate-200">{f.maintenance_status.replace(/_/g, " ")}</b> (tool wear {fmtNum(f.tool_wear_min, 0)} min).</p>}
          </Section>

          <Section title="Health" right={<span className="text-sm font-semibold tabular-nums text-white">{asset.health ? fmtNum(asset.health.score, 1) : "–"}<span className="text-xs font-normal text-slate-500"> / 100</span></span>}>
            <HealthBar value={asset.health?.score} />
            <p className="mt-1.5 text-[11px] leading-snug text-slate-500">Basis: {asset.health?.basis ?? "not available"}. Refreshed about every 5 s.</p>
          </Section>

          <Section title="Live values vs rated" right={<span className="text-[10px] text-slate-500">simulated, 1 Hz</span>}>
            {f ? (
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-wide text-slate-500"><th className="pb-1 font-medium">Signal</th><th className="pb-1 font-medium">Now</th><th className="pb-1 font-medium">Rated</th><th className="pb-1 text-right font-medium">Δ</th></tr>
                </thead>
                <tbody className="divide-y divide-ink-700/50">
                  {liveRows(asset, f).map((r) => (
                    <tr key={r.label}>
                      <td className="py-1 pr-2 text-slate-300">{r.label}</td>
                      <td className="py-1 pr-2 tabular-nums text-white">{r.value}</td>
                      <td className="py-1 pr-2 tabular-nums text-slate-400">{r.rated}</td>
                      <td className="py-1 text-right"><Dev ratio={r.ratio} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-xs text-slate-400">No live reading available yet.</p>
            )}
          </Section>

          <Section title="Model outputs">
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
              <div>
                <dt className="text-slate-500">Anomaly score</dt>
                <dd className="text-sm font-semibold tabular-nums text-white">{f?.warming_up ? "warming up" : f?.anomaly_score !== null && f?.anomaly_score !== undefined ? f.anomaly_score.toFixed(2) : "–"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Failure risk</dt>
                <dd className="mt-0.5">{f?.warming_up ? <span className="text-sm text-white">warming up</span> : <RiskBadge band={f?.risk_band} value={f?.failure_risk} />}</dd>
              </div>
            </dl>
            <p className="mt-2 text-[11px] leading-snug text-slate-500">Anomaly detector and failure-risk model outputs on simulated telemetry; see Analytics &amp; Models for their stated limits.</p>
          </Section>
        </>
      ) : (
        <Section title="Asset type">
          <p className="text-xs text-slate-300">{SHAPE_INFO[shape].label} in the <b>{asset.zone}</b> layer. It has no process telemetry in this simulation; its state is shown through security events only.</p>
        </Section>
      )}

      <Section title="Security level" right={<span className="text-sm font-semibold tabular-nums text-violet-300">{fmtPct(sec)}</span>}>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-700" role="meter" aria-label="Security level" aria-valuenow={Math.round(sec * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-violet-400" style={{ width: `${Math.round(sec * 100)}%` }} />
        </div>
        <p className="mt-1.5 text-[11px] leading-snug text-slate-500">{sec > 0.02 ? "Decaying level from recent simulated security events on this asset. A violet ring marks it in the plant view." : "No recent security events on this asset."}</p>
      </Section>

      <Section title={`Open incidents (${incidents.length})`}>
        {incidents.length === 0 ? (
          <p className="text-xs text-slate-400">None affecting this asset.</p>
        ) : (
          <ul className="space-y-1.5">
            {incidents.map((i) => (
              <li key={i.id}>
                <Link href={`/app/incidents/${encodeURIComponent(i.id)}`} className="flex items-start gap-2 rounded-lg bg-ink-900/60 px-2 py-1.5 text-xs hover:bg-ink-800">
                  <SeverityBadge severity={i.severity} />
                  <span className="min-w-0 flex-1"><span className="font-mono text-slate-300">{i.id}</span> <span className="text-slate-400">· {i.status}</span><span className="block truncate text-slate-200">{i.title}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={`Connected assets (${neighbours.length})`}>
        {neighbours.length === 0 ? (
          <p className="text-xs text-slate-400">No links.</p>
        ) : (
          <ul className="space-y-1">
            {neighbours.map((n) => {
              const o = byId.get(n.id);
              const r = relOf(n.relation);
              return (
                <li key={`${n.id}-${n.relation}-${n.linkIndex}`}>
                  <button onClick={() => onSelect(n.id)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs hover:bg-ink-800" title={r.hint}>
                    <span aria-hidden="true" className="inline-block h-0.5 w-4 shrink-0 rounded" style={{ background: r.color }} />
                    <span className="w-28 shrink-0 text-slate-400">{n.direction === "out" ? "" : "← "}{r.label}{n.direction === "out" ? " →" : ""}</span>
                    <span className="min-w-0 truncate"><span className="font-mono text-slate-200">{n.id}</span> <span className="text-slate-500">{o?.name}</span></span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <div className="flex flex-wrap gap-2 border-t border-ink-700/60 px-4 py-3">
        {machine && <LinkButton href={`/app/machines/${asset.id}`} size="sm">Open machine page</LinkButton>}
        <Button variant="secondary" size="sm" onClick={() => onFocus(asset.id)}><Crosshair size={13} /> Focus camera</Button>
      </div>
    </div>
  );
}

export function AssetList({ data, selected, onSelect }: { data: PanelData; selected: string | null; onSelect: (id: string) => void }) {
  const zones = [...new Set(data.assets.map((a) => a.zone))];
  const machines = data.assets.filter(isMachine);
  const counts: Record<Tone, number> = { ok: 0, warn: 0, alarm: 0, idle: 0, warming: 0, offline: 0 };
  machines.forEach((m) => (counts[data.vis.get(m.id)?.tone ?? "offline"] += 1));
  const secN = data.assets.filter((a) => (data.vis.get(a.id)?.sec ?? 0) >= 0.05).length;
  return (
    <div>
      <div className="px-4 pb-3 pt-3">
        <h2 className="text-sm font-semibold text-white">Plant overview</h2>
        <p className="mt-0.5 text-xs text-slate-400">{machines.length} machines, {data.assets.length - machines.length} IT/OT/cloud assets. Select an asset in the plant view or below.</p>
        <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Machine states">
          {(["ok", "warn", "alarm", "warming", "idle", "offline"] as Tone[]).filter((t) => counts[t] > 0).map((t) => (
            <Badge key={t}><Dot tone={t} /> {counts[t]} {TONE_LABEL[t].toLowerCase()}</Badge>
          ))}
          {secN > 0 && <Badge tone="sec">{secN} with security events</Badge>}
        </div>
      </div>
      {data.incidents.length > 0 && (
        <Section title={`Open incidents (${data.incidents.length})`}>
          <ul className="space-y-1.5">
            {data.incidents.map((i) => (
              <li key={i.id} className="rounded-lg bg-ink-900/60 px-2 py-1.5 text-xs">
                <div className="flex items-center gap-2">
                  <SeverityBadge severity={i.severity} />
                  <Link href={`/app/incidents/${encodeURIComponent(i.id)}`} className="font-mono text-slate-200 hover:underline">{i.id}</Link>
                  <span className="text-slate-500">{i.status}</span>
                </div>
                <div className="mt-0.5 truncate text-slate-300">{i.title}</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {i.assets.map((a) => (
                    <button key={a} onClick={() => onSelect(a)} className="rounded bg-ink-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 hover:bg-ink-700">{a}</button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          {!data.incidentDetail && <p className="mt-2 text-[11px] text-slate-500">Your role sees each incident&apos;s primary asset only.</p>}
        </Section>
      )}
      {zones.map((z) => (
        <Section key={z} title={z}>
          <ul className="space-y-0.5">
            {data.assets.filter((a) => a.zone === z).map((a) => {
              const v = data.vis.get(a.id);
              const m = isMachine(a);
              return (
                <li key={a.id}>
                  <button onClick={() => onSelect(a.id)} aria-current={selected === a.id ? "true" : undefined} className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs hover:bg-ink-800", selected === a.id && "bg-ink-800")}>
                    {m ? <Dot tone={v?.tone ?? "offline"} /> : <span aria-hidden="true" className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: SHAPE_INFO[shapeOf(a)].color }} />}
                    <span className="font-mono text-slate-200">{a.id}</span>
                    <span className="min-w-0 flex-1 truncate text-slate-500">{a.name}</span>
                    {m && <span className="shrink-0 text-[10px] text-slate-400">{v?.tone === "warming" ? "warming up" : v?.status ?? "–"}</span>}
                    {(v?.sec ?? 0) >= 0.05 && <span className="shrink-0 rounded bg-violet-500/20 px-1 text-[10px] text-violet-300" title="recent security events">sec {Math.round((v?.sec ?? 0) * 100)}%</span>}
                    {v?.incident && <span className="shrink-0 rounded bg-sky-500/20 px-1 text-[10px] text-sky-200" title="affected by an open incident">inc</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </Section>
      ))}
    </div>
  );
}
