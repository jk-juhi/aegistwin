"use client";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { AlarmDot, RiskBadge, StatusPill } from "@/components/asset";
import { COLORS, TimeSeries } from "@/components/charts";
import { Badge, Card, Empty, HealthBar, SimBadge, Spinner } from "@/components/ui";
import { cn, fmtNum } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import { AlarmTag, Criticality, KindIcon, OfflineNotice, QueryError, SecurityLevel, ZoneBadge } from "../common";
import { ENGINE_RULES, kindLabel, type FleetAsset } from "../fleet";
import { Chips, PredictionPanel, RangeChips, TelemetryPanel } from "./ChartPanels";
import { AssetSecurityCard, ConnectionsCard, ExplanationCard, MaintenancePanel, RelatedIncidentsCard, SensorTiles } from "./Panels";
import type { AssetDetail } from "./shared";

export type Names = Map<string, { name: string; kind: string }>;

export function BackLink() {
  return (
    <Link href="/app/machines" className="mb-3 inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white">
      <ArrowLeft size={13} aria-hidden="true" /> Machines &amp; assets
    </Link>
  );
}

function Tile({ label, children, hint, className }: { label: string; children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-xl border border-ink-700/70 bg-ink-850/80 p-3.5", className)}>
      <div className="text-[11px] uppercase tracking-wide text-slate-400">{label}</div>
      <div className="mt-1">{children}</div>
      {hint && <div className="mt-1.5 text-[11px] leading-snug text-slate-500">{hint}</div>}
    </div>
  );
}

function Header({ a, d }: { a: FleetAsset; d: AssetDetail }) {
  return (
    <div className="mb-4">
      <BackLink />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xl font-semibold text-white">
            <KindIcon kind={a.kind} size={20} className="text-brand-300" />
            {a.name}
            {a.isMachine && <StatusPill status={a.status} warmingUp={a.warmingUp} />}
            <AlarmTag active={a.alarm} />
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-400">
            <span className="font-mono text-slate-300">{a.id}</span>
            <span>{kindLabel(a.kind)}{d.profile ? ` · profile ${d.profile}` : ""}</span>
            <span className="flex items-center gap-1.5">Zone <ZoneBadge zone={a.zone} /></span>
            <Criticality value={a.criticality} />
            {a.tags.map((t) => <Badge key={t} tone="warn">{t}</Badge>)}
            <SimBadge />
          </div>
        </div>
        {a.isMachine && (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <AlarmDot active={a.alarm} /> {a.alarm ? "alarm active" : "no alarm"}
          </div>
        )}
      </div>
    </div>
  );
}

function HealthTile({ a }: { a: FleetAsset }) {
  const h = a.health;
  return (
    <Tile label="Health index" hint={h ? <>Basis: {h.basis}. A transparent summary of model outputs, not a measurement.</> : undefined}>
      <div className="flex items-baseline gap-1">
        <span className={cn("text-2xl font-semibold tabular-nums", !h ? "text-white" : h.score >= 80 ? "text-emerald-300" : h.score >= 55 ? "text-amber-300" : "text-rose-300")}>{h ? fmtNum(h.score, 1) : "–"}</span>
        <span className="text-xs text-slate-500">/ 100</span>
      </div>
      <HealthBar value={h?.score} className="mt-1.5" />
    </Tile>
  );
}

// =================================================================================================== machine / robot
export function MachineView({ a, d, names, online, status, reload, pollError }: { a: FleetAsset; d: AssetDetail; names: Names; online: boolean; status: string; reload: () => void; pollError: boolean }) {
  const [minutes, setMinutes] = useState<5 | 15 | 60>(15);
  const scored = a.status === "running" && !a.warmingUp && a.anomaly !== null;
  const range = <RangeChips value={minutes} onChange={setMinutes} />;
  return (
    <div>
      <Header a={a} d={d} />
      <OfflineNotice online={online} status={status} pollError={pollError} />

      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <HealthTile a={a} />
        <Tile label="Anomaly score" hint={<>0.5 = detector threshold. Alarm: ≥ {ENGINE_RULES.alarmHits} of the last {ENGINE_RULES.alarmWindow} s at ≥ {ENGINE_RULES.alarmCut}.</>}>
          {a.warmingUp ? (
            <span className="text-lg font-semibold text-sky-300">warming up</span>
          ) : !scored ? (
            <span className="text-lg font-semibold text-slate-400">not scored</span>
          ) : (
            <span className={cn("text-2xl font-semibold tabular-nums", a.anomaly! >= 0.8 ? "text-rose-300" : a.anomaly! >= 0.5 ? "text-amber-300" : "text-white")}>{a.anomaly!.toFixed(2)}</span>
          )}
          {a.warmingUp && <div className="mt-0.5 text-[11px] text-slate-500">not scored for ~{ENGINE_RULES.warmupSeconds} s after start-up</div>}
        </Tile>
        <Tile label="Failure risk" hint="From a model trained on the synthetic AI4I 2020 dataset, applied to simulated telemetry (~every 5 s). Demonstration only.">
          {a.risk === null || a.warmingUp ? (
            <span className="text-lg font-semibold text-slate-400">{a.warmingUp ? "warming up" : "–"}</span>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-2xl font-semibold tabular-nums text-white">{(a.risk * 100).toFixed(0)}%</span>
              <RiskBadge band={a.band} />
            </div>
          )}
        </Tile>
        <Tile label="Security level" hint="Recent security events on this asset (0–1, decays within 3 min).">
          <div className="flex items-center gap-2">
            <span className="text-2xl font-semibold tabular-nums text-white">{a.security.toFixed(2)}</span>
            <SecurityLevel level={a.security} />
          </div>
        </Tile>
      </div>

      <section aria-label="Live sensors" className="mb-4">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Live sensors vs rated values</h2>
        <SensorTiles a={a} />
        <p className="mt-2 text-[11px] text-slate-500">Colour: amber / red = more than 25 % / 60 % from the rated value while running (display aid; the anomaly model uses the same ratios).</p>
      </section>

      <div className="mb-4 space-y-4">
        <TelemetryPanel id={a.id} rated={a.rated} minutes={minutes} rangeControl={range} />
        <PredictionPanel id={a.id} minutes={minutes} />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <ExplanationCard a={a} d={d} />
          <RelatedIncidentsCard incidents={d.incidents} />
          <ConnectionsCard id={a.id} links={d.links} names={names} />
        </div>
        <div className="min-w-0 space-y-4">
          <MaintenancePanel id={a.id} riskBand={a.band} onChanged={reload} />
          <AssetSecurityCard id={a.id} level={a.security} />
        </div>
      </div>
    </div>
  );
}

// =================================================================================================== PLC / network / server / cloud
interface CloudResp { bucket_s: number; series: Record<string, { t: number; cpu_pct: number; mem_pct: number; egress_mbps: number; ingest_msgs_s: number; api_error_rate: number }[]> }
const CLOUD_METRICS = [
  { key: "cpu_pct", label: "CPU", unit: "%" },
  { key: "mem_pct", label: "Memory", unit: "%" },
  { key: "egress_mbps", label: "Egress", unit: "Mbps" },
  { key: "ingest_msgs_s", label: "Ingest", unit: "msgs/s" },
  { key: "api_error_rate", label: "API error rate", unit: "" },
] as const;
type CloudKey = (typeof CLOUD_METRICS)[number]["key"];

function CloudMetricsCard({ id }: { id: string }) {
  const [metric, setMetric] = useState<CloudKey>("cpu_pct");
  const [minutes, setMinutes] = useState<5 | 15 | 60>(15);
  const { data, error, loading, reload } = useFetch<CloudResp>("/cloud/metrics", { minutes }, { intervalMs: 15000 });
  const m = CLOUD_METRICS.find((x) => x.key === metric)!;
  const rows = useMemo(() => (data?.series[id] ?? []).map((p) => ({ t: p.t, v: p[metric] })), [data, id, metric]);
  const last = rows.length ? rows[rows.length - 1].v : null;
  return (
    <Card title="Cloud service metrics" subtitle={`Simulated service metrics${data ? `, ${data.bucket_s} s buckets` : ""}. Egress spikes are what the data-exfiltration scenario produces.`} actions={<RangeChips value={minutes} onChange={setMinutes} />}>
      <div className="mb-3"><Chips label="Metric" items={CLOUD_METRICS.map((x) => ({ key: x.key, label: x.label }))} value={metric} onChange={setMetric} /></div>
      {loading && !data ? (
        <Spinner />
      ) : error && !data ? (
        <QueryError error={error} what="cloud metrics" retry={reload} />
      ) : rows.length < 2 ? (
        <Empty>No metrics stored for this service in the selected window.</Empty>
      ) : (
        <>
          <TimeSeries data={rows} series={[{ key: "v", label: `${m.label}${m.unit ? ` (${m.unit})` : ""}`, color: COLORS.brand }]} height={220} />
          <p className="mt-2 text-xs text-slate-400">Latest: <b className="tabular-nums text-slate-100">{fmtNum(last, 2)}</b> {m.unit}</p>
        </>
      )}
    </Card>
  );
}

export function OtherView({ a, d, names, online, status, pollError }: { a: FleetAsset; d: AssetDetail; names: Names; online: boolean; status: string; pollError: boolean }) {
  return (
    <div>
      <Header a={a} d={d} />
      <OfflineNotice online={online} status={status} pollError={pollError} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Asset type"><span className="flex items-center gap-2 text-lg font-semibold text-white"><KindIcon kind={a.kind} size={18} className="text-brand-300" />{kindLabel(a.kind)}</span></Tile>
        <Tile label="Criticality" hint="1 (low) – 5 (critical); weights risk and priority."><Criticality value={a.criticality} /></Tile>
        <Tile label="Security level" hint="Recent security events on this asset (0–1, decays within 3 min).">
          <div className="flex items-center gap-2"><span className="text-2xl font-semibold tabular-nums text-white">{a.security.toFixed(2)}</span><SecurityLevel level={a.security} /></div>
        </Tile>
        <HealthTile a={a} />
      </div>
      <p className="mb-4 rounded-lg border border-ink-700/60 bg-ink-850/60 p-3 text-xs leading-relaxed text-slate-400">
        This is {a.kind === "plc" ? "a programmable logic controller" : a.kind === "cloud" ? "a cloud service" : a.kind === "network" ? "a network device" : "an IT/OT server or workstation"} in the simulated factory. It has no machine sensors, anomaly score or failure-risk model – it is watched through security events only, so its health index reflects security activity alone.
      </p>
      {a.kind === "cloud" && <div className="mb-4"><CloudMetricsCard id={a.id} /></div>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <ConnectionsCard id={a.id} links={d.links} names={names} />
          <RelatedIncidentsCard incidents={d.incidents} />
        </div>
        <div className="min-w-0 space-y-4">
          <AssetSecurityCard id={a.id} level={a.security} />
        </div>
      </div>
    </div>
  );
}
