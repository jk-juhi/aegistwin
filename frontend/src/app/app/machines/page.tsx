"use client";
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useId, useMemo, useState } from "react";
import { AlarmDot, RiskBadge, StatusPill } from "@/components/asset";
import { AlarmTag, Criticality, KindIcon, OfflineNotice, QueryError, ScoreSpark, SecurityLevel, ZoneBadge } from "@/components/dashboard/common";
import { FleetCard } from "@/components/dashboard/FleetCard";
import { SENSOR_BY_KEY, buildScoreSeries, deviation, deviationTone, kindLabel, toneText, useFleet, type FleetAsset, type SensorKey } from "@/components/dashboard/fleet";
import { Badge, Button, Card, Empty, HealthBar, PageHeader, Spinner, Tabs, inputClass } from "@/components/ui";
import { cn, fmtNum } from "@/lib/format";
import { useFetch } from "@/lib/hooks";

type Group = "machines" | "network";
type SortKey = "name" | "zone" | "kind" | "status" | "health" | "anomaly" | "risk" | "temperature_c" | "vibration_mms" | "energy_kw" | "criticality" | "security" | "links";
interface Link2 { source: string; target: string; relation: string }

const selectClass = cn(inputClass, "w-auto min-w-0 py-1.5");

function sortValue(a: FleetAsset, k: SortKey, links: Map<string, number>): string | number | null {
  switch (k) {
    case "name": return a.name.toLowerCase();
    case "zone": return a.zone.toLowerCase();
    case "kind": return a.kind;
    case "status": return a.warmingUp ? "warming up" : (a.status ?? null);
    case "health": return a.health?.score ?? null;
    case "anomaly": return a.warmingUp ? null : a.anomaly;
    case "risk": return a.warmingUp ? null : a.risk;
    case "temperature_c": case "vibration_mms": case "energy_kw": return a.sensors[k] ?? null;
    case "criticality": return a.criticality;
    case "security": return a.security;
    case "links": return links.get(a.id) ?? 0;
  }
}

function MachinesInner() {
  const params = useSearchParams();
  const uid = useId();
  const fleet = useFleet();
  const topo = useFetch<{ links: Link2[] }>("/topology");
  const [group, setGroup] = useState<Group>(params.get("group") === "network" ? "network" : "machines");
  const [q, setQ] = useState("");
  const [zone, setZone] = useState("");
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [alarmOnly, setAlarmOnly] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "zone", dir: 1 });

  const series = useMemo(() => buildScoreSeries(fleet.history), [fleet.history]);
  const linkCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of topo.data?.links ?? []) {
      m.set(l.source, (m.get(l.source) ?? 0) + 1);
      m.set(l.target, (m.get(l.target) ?? 0) + 1);
    }
    return m;
  }, [topo.data]);

  const base = group === "machines" ? fleet.machines : fleet.others;
  const zones = useMemo(() => [...new Set(base.map((a) => a.zone))].sort(), [base]);
  const kinds = useMemo(() => [...new Set(base.map((a) => a.kind))].sort(), [base]);
  const statuses = useMemo(() => [...new Set(base.map((a) => a.status).filter((s): s is string => !!s))].sort(), [base]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const f = base.filter((a) => {
      if (needle && !`${a.id} ${a.name} ${a.zone} ${a.kind} ${a.tags.join(" ")}`.toLowerCase().includes(needle)) return false;
      if (zone && a.zone !== zone) return false;
      if (kind && a.kind !== kind) return false;
      if (group === "machines") {
        if (status === "warming up" ? !a.warmingUp : status && a.status !== status) return false;
        if (alarmOnly && !a.alarm) return false;
      } else if (alarmOnly && a.security < 0.25) return false;
      return true;
    });
    return f.sort((x, y) => {
      const a = sortValue(x, sort.key, linkCount);
      const b = sortValue(y, sort.key, linkCount);
      if (a === null && b === null) return x.id.localeCompare(y.id);
      if (a === null) return 1;
      if (b === null) return -1;
      const c = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));
      return c !== 0 ? c * sort.dir : x.id.localeCompare(y.id);
    });
  }, [base, q, zone, kind, status, alarmOnly, group, sort, linkCount]);

  const filtersActive = !!(q || zone || kind || status || alarmOnly);
  const clear = () => { setQ(""); setZone(""); setKind(""); setStatus(""); setAlarmOnly(false); };
  const switchGroup = (g: Group) => { setGroup(g); clear(); setSort({ key: g === "machines" ? "zone" : "kind", dir: 1 }); };
  const toggleSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: 1 }));

  // plain render function (not a component) so the sort buttons keep keyboard focus across the 1 Hz live re-renders
  const th = (k: SortKey, children: string, className?: string) => (
    <th key={k} scope="col" aria-sort={sort.key === k ? (sort.dir === 1 ? "ascending" : "descending") : "none"} className={cn("whitespace-nowrap px-3 py-2 font-medium", className)}>
      <button onClick={() => toggleSort(k)} className="inline-flex items-center gap-1 uppercase tracking-wider hover:text-white">
        {children}
        {sort.key === k ? sort.dir === 1 ? <ArrowUp size={12} aria-hidden="true" /> : <ArrowDown size={12} aria-hidden="true" /> : <ArrowUpDown size={12} className="opacity-40" aria-hidden="true" />}
      </button>
    </th>
  );

  return (
    <div>
      <PageHeader
        title="Machines & assets"
        subtitle="Every monitored asset of the simulated factory: machines and robots with live telemetry, plus the network, IT/OT and cloud assets that are watched for security activity."
      />
      <OfflineNotice online={fleet.online} status={fleet.status} pollError={!!fleet.error && fleet.assets.length > 0} />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <Tabs<Group>
          tabs={[
            { key: "machines", label: `Machines (${fleet.machines.length})` },
            { key: "network", label: `Network & IT / OT assets (${fleet.others.length})` },
          ]}
          value={group}
          onChange={switchGroup}
        />
        <p className="text-xs text-slate-400" aria-live="polite">
          {fleet.loading ? "Loading…" : `Showing ${rows.length} of ${base.length}`}
          {fleet.online ? " · live values" : " · last known values"}
        </p>
      </div>

      <Card pad={false} className="mb-4">
        <div className="flex flex-wrap items-end gap-3 p-3">
          <div className="min-w-[12rem] flex-1">
            <label htmlFor={`${uid}-q`} className="mb-1 block text-[11px] uppercase tracking-wide text-slate-400">Search</label>
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
              <input id={`${uid}-q`} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ID, name, zone, kind…" className={cn(inputClass, "py-1.5 pl-8")} />
            </div>
          </div>
          <div>
            <label htmlFor={`${uid}-zone`} className="mb-1 block text-[11px] uppercase tracking-wide text-slate-400">Zone</label>
            <select id={`${uid}-zone`} value={zone} onChange={(e) => setZone(e.target.value)} className={selectClass}>
              <option value="">All zones</option>
              {zones.map((z) => <option key={z} value={z}>{z}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor={`${uid}-kind`} className="mb-1 block text-[11px] uppercase tracking-wide text-slate-400">Kind</label>
            <select id={`${uid}-kind`} value={kind} onChange={(e) => setKind(e.target.value)} className={selectClass}>
              <option value="">All kinds</option>
              {kinds.map((k) => <option key={k} value={k}>{kindLabel(k)}</option>)}
            </select>
          </div>
          {group === "machines" && (
            <div>
              <label htmlFor={`${uid}-status`} className="mb-1 block text-[11px] uppercase tracking-wide text-slate-400">Status</label>
              <select id={`${uid}-status`} value={status} onChange={(e) => setStatus(e.target.value)} className={selectClass}>
                <option value="">Any status</option>
                {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
                <option value="warming up">warming up</option>
              </select>
            </div>
          )}
          <label className="flex items-center gap-2 pb-2 text-sm text-slate-200">
            <input type="checkbox" checked={alarmOnly} onChange={(e) => setAlarmOnly(e.target.checked)} className="h-4 w-4 accent-sky-500" />
            {group === "machines" ? "Alarms only" : "Elevated security activity only"}
          </label>
          {filtersActive && <Button variant="ghost" size="sm" onClick={clear} className="mb-1.5">Clear filters</Button>}
        </div>
      </Card>

      {fleet.loading ? (
        <Spinner label="Loading assets…" />
      ) : fleet.error && fleet.assets.length === 0 ? (
        <QueryError error={fleet.error} what="the asset list" retry={fleet.reload} />
      ) : rows.length === 0 ? (
        <Empty>
          {base.length === 0 ? "No assets of this group are registered." : "No asset matches the current filters."}
          {filtersActive && <> <button onClick={clear} className="ml-1 text-brand-300 underline">Clear filters</button></>}
        </Empty>
      ) : group === "machines" ? (
        <>
          {/* desktop table */}
          <div className="hidden overflow-x-auto rounded-xl border border-ink-700/70 bg-ink-850/80 md:block">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Machines with live status, health, anomaly score, failure risk and key sensor values. Column headers sort the table.</caption>
              <thead>
                <tr className="border-b border-ink-700 text-xs text-slate-400">
                  <th scope="col" className="w-8 px-3 py-2"><span className="sr-only">Alarm</span></th>
                  {th("name", "Machine")}
                  {th("zone", "Zone")}
                  {th("status", "Status")}
                  {th("health", "Health")}
                  {th("anomaly", "Anomaly")}
                  {th("risk", "Failure risk")}
                  {th("temperature_c", "Temp")}
                  {th("vibration_mms", "Vibration")}
                  {th("energy_kw", "Power")}
                  {th("criticality", "Crit.")}
                  <th scope="col" className="hidden whitespace-nowrap px-3 py-2 font-medium uppercase tracking-wider 2xl:table-cell">Trend 2 min</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-700/60">
                {rows.map((a) => (
                  <tr key={a.id} className={cn("hover:bg-ink-800/50", a.alarm && "bg-rose-500/5")}>
                    <td className="px-3 py-2"><AlarmDot active={a.alarm} /></td>
                    <td className="px-3 py-2">
                      <Link href={`/app/machines/${encodeURIComponent(a.id)}`} className="whitespace-nowrap font-medium text-slate-100 hover:underline">{a.name}</Link>
                      <div className="font-mono text-[11px] text-slate-400">{a.id}{a.kind !== "machine" ? ` · ${a.kind}` : ""}</div>
                    </td>
                    <td className="px-3 py-2"><ZoneBadge zone={a.zone} /></td>
                    <td className="px-3 py-2"><div className="flex flex-wrap items-center gap-1"><StatusPill status={a.status} warmingUp={a.warmingUp} /><AlarmTag active={a.alarm} /></div></td>
                    <td className="px-3 py-2">
                      <div className="w-20">
                        <div className="mb-1 text-xs tabular-nums text-slate-200">{a.health ? fmtNum(a.health.score, 0) : "–"}</div>
                        <HealthBar value={a.health?.score} />
                      </div>
                    </td>
                    <td className={cn("px-3 py-2 tabular-nums", !a.warmingUp && a.anomaly !== null && a.anomaly >= 0.8 ? "text-rose-300" : !a.warmingUp && a.anomaly !== null && a.anomaly >= 0.5 ? "text-amber-300" : "text-slate-200")}>
                      {a.warmingUp ? <span className="text-xs text-slate-500">warming up</span> : a.status !== "running" ? <span className="text-xs text-slate-500">not scored</span> : a.anomaly !== null ? a.anomaly.toFixed(2) : "–"}
                    </td>
                    <td className="px-3 py-2">{a.warmingUp || a.risk === null ? <span className="text-xs text-slate-500">–</span> : <RiskBadge band={a.band} value={a.risk} />}</td>
                    {(["temperature_c", "vibration_mms", "energy_kw"] as SensorKey[]).map((k) => {
                      const def = SENSOR_BY_KEY[k];
                      const tone = deviationTone(a.status === "running" ? deviation(def, a.sensors[k], a.rated, a.ambient) : null);
                      return (
                        <td key={k} className={cn("whitespace-nowrap px-3 py-2 tabular-nums", toneText[tone])}>
                          {fmtNum(a.sensors[k], def.digits)} <span className="text-[10px] text-slate-500">{def.unit}</span>
                        </td>
                      );
                    })}
                    <td className="px-3 py-2"><Criticality value={a.criticality} compact /></td>
                    <td className="hidden w-28 px-3 py-2 2xl:table-cell"><ScoreSpark values={series.get(a.id) ?? []} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* mobile cards */}
          <div className="grid gap-3 sm:grid-cols-2 md:hidden">
            {rows.map((a) => <FleetCard key={a.id} a={a} series={series.get(a.id)} />)}
          </div>
        </>
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-xl border border-ink-700/70 bg-ink-850/80 md:block">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Network, IT/OT and cloud assets with their recent security activity level. Column headers sort the table.</caption>
              <thead>
                <tr className="border-b border-ink-700 text-xs text-slate-400">
                  {th("name", "Asset")}
                  {th("kind", "Kind")}
                  {th("zone", "Zone")}
                  {th("criticality", "Criticality")}
                  {th("security", "Security activity")}
                  {th("health", "Health (security only)")}
                  {th("links", "Links")}
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-700/60">
                {rows.map((a) => (
                  <tr key={a.id} className="hover:bg-ink-800/50">
                    <td className="px-3 py-2">
                      <Link href={`/app/machines/${encodeURIComponent(a.id)}`} className="font-medium text-slate-100 hover:underline">{a.name}</Link>
                      <div className="font-mono text-[11px] text-slate-400">{a.id}</div>
                    </td>
                    <td className="px-3 py-2"><span className="inline-flex items-center gap-1.5 text-slate-200"><KindIcon kind={a.kind} className="text-slate-500" />{kindLabel(a.kind)}</span></td>
                    <td className="px-3 py-2"><ZoneBadge zone={a.zone} /></td>
                    <td className="px-3 py-2"><Criticality value={a.criticality} /></td>
                    <td className="px-3 py-2"><SecurityLevel level={a.security} /></td>
                    <td className="px-3 py-2"><div className="w-24"><div className="mb-1 text-xs tabular-nums text-slate-200">{a.health ? fmtNum(a.health.score, 0) : "–"}</div><HealthBar value={a.health?.score} /></div></td>
                    <td className="px-3 py-2 tabular-nums text-slate-300">{topo.data ? (linkCount.get(a.id) ?? 0) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 md:hidden">
            {rows.map((a) => (
              <li key={a.id}>
                <Link href={`/app/machines/${encodeURIComponent(a.id)}`} className="block rounded-xl border border-ink-700/70 bg-ink-850/80 p-3.5 hover:bg-ink-800/80">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-white">{a.name}</div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400"><span className="font-mono">{a.id}</span><ZoneBadge zone={a.zone} /></div>
                    </div>
                    <Badge tone="slate"><KindIcon kind={a.kind} size={11} /> {kindLabel(a.kind)}</Badge>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <span className="text-[11px] text-slate-400">Security activity</span><SecurityLevel level={a.security} />
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <span className="text-[11px] text-slate-400">Criticality</span><Criticality value={a.criticality} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-3 text-[11px] text-slate-500">
        Colour of sensor values: amber / red = more than 25 % / 60 % from the rated value (a display aid). Health basis: {fleet.machines.find((m) => m.health)?.health?.basis ?? "see the API"}. All assets are simulated.
      </p>
    </div>
  );
}

export default function MachinesPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <MachinesInner />
    </Suspense>
  );
}
