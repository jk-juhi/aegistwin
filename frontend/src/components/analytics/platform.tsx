"use client";
import Link from "next/link";
import { Lock } from "lucide-react";
import { Card, Empty, Stat, Table, Td } from "@/components/ui";
import { fmtNum, fmtTime, SEVERITY_ORDER, verdictLabel } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import { useFetch } from "@/lib/hooks";
import { FetchView, fmtDuration, fmtMs, HBars, KV, Note } from "./common";
import type { AnalyticsOverview, IncidentSummary, Rolling, SecuritySummary } from "./types";

const sevTone = (s: string): "brand" | "ok" | "warn" | "bad" | "slate" => ({ info: "slate", low: "brand", medium: "warn", high: "bad", critical: "bad" } as const)[s as "info"] ?? "slate";

function countBy<T>(rows: T[], f: (r: T) => string): Record<string, number> {
  const o: Record<string, number> = {};
  for (const r of rows) o[f(r)] = (o[f(r)] ?? 0) + 1;
  return o;
}

function RollingRow({ name, r }: { name: string; r: Rolling }) {
  return (
    <tr>
      <Td>{name}</Td>
      <Td className="tabular-nums text-slate-400">{fmtNum(r.n, 0)}</Td>
      <Td className="tabular-nums">{fmtMs(r.p50)}</Td>
      <Td className="tabular-nums">{fmtMs(r.p95)}</Td>
      <Td className="tabular-nums text-slate-400">{fmtMs(r.mean)}</Td>
      <Td className="tabular-nums text-slate-400">{fmtMs(r.max)}</Td>
    </tr>
  );
}

export function PlatformAnalytics() {
  const { can } = useAuth();
  const ov = useFetch<AnalyticsOverview>("/analytics/overview", undefined, { intervalMs: 10000 });
  const inc = useFetch<{ incidents: IncidentSummary[] }>("/incidents", { limit: 200 }, { intervalMs: 30000 });
  const sec = useFetch<SecuritySummary>(can("read:security") ? "/security/summary" : null, undefined, { intervalMs: 30000 });
  const assets = useFetch<{ assets: { id: string; kind: string; alarm: boolean; reading: { warming_up: boolean } | null }[] }>("/assets", undefined, { intervalMs: 10000 });
  const machines = (assets.data?.assets ?? []).filter((a) => a.reading && !a.reading.warming_up);
  const alarmed = machines.filter((a) => a.alarm);

  return (
    <FetchView state={ov} what="platform analytics">
      {(d) => {
        const incs = inc.data?.incidents ?? [];
        const sevs = countBy(incs, (i) => i.severity);
        const verdicts = countBy(incs, (i) => i.verdict);
        const statuses = countBy(incs, (i) => i.status);
        return (
          <>
            <Note tone="info">
              <b>Measurements of this running demo instance.</b> {d.uptime_note} Latencies are rolling windows over the last 10 minutes; figures come from the demo server, not from a production deployment.
            </Note>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Process uptime" value={fmtDuration(d.process_uptime_s)} hint={`since ${fmtTime(d.since, true)}`} />
              <Stat label="Engine ticks" value={fmtNum(d.engine.ticks, 0)} hint={d.engine.last_error ? `last error: ${d.engine.last_error}` : `last tick ${fmtMs(d.engine.last_tick_ms)} · no errors`} tone={d.engine.last_error ? "bad" : "default"} />
              <Stat label="API latency p50 / p95" value={<span className="text-xl">{fmtMs(d.api_latency_ms_10min.p50)} / {fmtMs(d.api_latency_ms_10min.p95)}</span>} hint={`${fmtNum(d.api_latency_ms_10min.n, 0)} requests in 10 min`} />
              <Stat label="Sensor readings / s" value={fmtNum(d.sensor_readings_per_s_60s, 1)} hint={`security events: ${fmtNum(d.event_throughput_per_s_60s, 2)} / s`} />
              <Stat label="WebSocket clients" value={d.websocket.clients} hint={`${fmtNum(d.websocket.messages_sent, 0)} messages sent · ${d.websocket.slow_clients_dropped} slow clients dropped`} />
              <Stat label="Database ping" value={fmtMs(d.database.ping_ms)} hint={`${d.database.size_mb} MB · ${d.database.connections} connections`} />
              <Stat label="Running scenarios" value={d.engine.running_scenarios.length} hint={d.engine.running_scenarios.length ? d.engine.running_scenarios.join(", ") : "none"} />
              <Stat label="Machine alarms now" value={assets.data ? alarmed.length : "–"} tone={alarmed.length ? "bad" : "default"} hint={assets.data ? (alarmed.length ? alarmed.map((a) => a.id).join(", ") : `of ${machines.length} scored machines`) : "loading"} />
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card title="Latency by stage (last 10 min)" subtitle="Simulation tick, API requests and event processing" pad={false}>
                <Table head={["Stage", "n", "p50", "p95", "mean", "max"]}>
                  <RollingRow name="Simulation tick" r={d.tick_ms_10min} />
                  <RollingRow name="API request" r={d.api_latency_ms_10min} />
                  <RollingRow name="Event processing" r={d.event_processing_ms_10min} />
                </Table>
              </Card>
              <Card title="Inference latency per model" subtitle="In-process, since the server started" pad={false}>
                {Object.keys(d.inference).length === 0 ? (
                  <div className="p-4"><Empty>No inference calls recorded yet.</Empty></div>
                ) : (
                  <Table head={["Model", "Calls", "p50", "p95", "mean"]}>
                    {Object.entries(d.inference).map(([k, v]) => (
                      <tr key={k}>
                        <Td className="font-mono text-xs">{k}</Td>
                        <Td className="tabular-nums text-slate-400">{fmtNum(v.n_calls, 0)}</Td>
                        <Td className="tabular-nums">{fmtMs(v.p50_ms)}</Td>
                        <Td className="tabular-nums">{fmtMs(v.p95_ms)}</Td>
                        <Td className="tabular-nums text-slate-400">{fmtMs(v.mean_ms)}</Td>
                      </tr>
                    ))}
                  </Table>
                )}
              </Card>
            </div>

            <Card title="API latency by route (p95, last 10 min)" subtitle="The ten busiest routes">
              <HBars
                wide
                items={d.api_routes.map((r) => ({ label: <span className="font-mono">{r.route}</span>, title: r.route, value: r.p95 ?? 0, note: <span className="text-slate-500">n={r.n} · p50 {fmtNum(r.p50, 1)}</span> }))}
                format={(v) => `${fmtNum(v, 1)} ms`}
                empty="No requests recorded yet."
              />
            </Card>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card title="Incidents" subtitle={inc.data ? `Latest ${incs.length} incidents in this demo database (limit 200)` : "From /api/incidents"}>
                {inc.error && !inc.data ? (
                  <p className="text-sm text-slate-400">Incidents could not be loaded: {inc.error.message}</p>
                ) : !inc.data ? (
                  <p className="text-sm text-slate-500">Loading…</p>
                ) : incs.length === 0 ? (
                  <Empty>No incidents yet. Run a scenario in the Simulation Lab to create one.</Empty>
                ) : (
                  <div className="space-y-4">
                    <div>
                      <h3 className="mb-1.5 text-xs uppercase tracking-wider text-slate-400">By verdict</h3>
                      <HBars items={Object.entries(verdicts).map(([k, v]) => ({ label: verdictLabel[k] ?? k, value: v, tone: k === "possible_security_incident" ? "bad" : k === "operational_issue" ? "warn" : "slate" }))} max={incs.length} />
                    </div>
                    <div>
                      <h3 className="mb-1.5 text-xs uppercase tracking-wider text-slate-400">By severity</h3>
                      <HBars items={SEVERITY_ORDER.filter((s) => sevs[s]).reverse().map((s) => ({ label: s, value: sevs[s], tone: sevTone(s) }))} max={incs.length} />
                    </div>
                    <div>
                      <h3 className="mb-1.5 text-xs uppercase tracking-wider text-slate-400">By status</h3>
                      <HBars items={Object.entries(statuses).map(([k, v]) => ({ label: k.replace("_", " "), value: v }))} max={incs.length} tone="slate" />
                    </div>
                    <p className="text-xs text-slate-500">Verdicts are the correlation engine&apos;s evidence-based assessments (“possible …”), not confirmed findings. <Link href="/app/incidents" className="underline">Open incidents</Link></p>
                  </div>
                )}
              </Card>

              <div className="space-y-4">
                <Card title="Security events by severity" subtitle={sec.data ? `Last ${sec.data.window_minutes} min · ${sec.data.total} events` : "From /api/security/summary"}>
                  {!can("read:security") ? (
                    <p className="flex items-center gap-2 text-sm text-slate-400"><Lock size={14} aria-hidden="true" /> Security event statistics need security read access (analyst or admin).</p>
                  ) : sec.error && !sec.data ? (
                    <p className="text-sm text-slate-400">Could not be loaded: {sec.error.message}</p>
                  ) : !sec.data ? (
                    <p className="text-sm text-slate-500">Loading…</p>
                  ) : sec.data.total === 0 ? (
                    <Empty>No security events in the last {sec.data.window_minutes} min.</Empty>
                  ) : (
                    <div className="space-y-3">
                      <HBars items={[...SEVERITY_ORDER].reverse().filter((s) => sec.data!.by_severity[s]).map((s) => ({ label: s, value: sec.data!.by_severity[s], tone: sevTone(s) }))} max={sec.data.total} />
                      <h3 className="text-xs uppercase tracking-wider text-slate-400">By source</h3>
                      <HBars items={Object.entries(sec.data.by_source).map(([k, v]) => ({ label: k, value: v }))} max={sec.data.total} tone="slate" />
                    </div>
                  )}
                </Card>

                <Card title="Database" subtitle="PostgreSQL behind this demo">
                  <KV items={[
                    { k: "Ping", v: fmtMs(d.database.ping_ms) },
                    { k: "Size", v: `${fmtNum(d.database.size_mb, 1)} MB` },
                    { k: "Connections", v: d.database.connections },
                    { k: "Oldest sensor reading", v: fmtTime(d.database.oldest_sensor_reading, true) },
                  ]} />
                  <h3 className="mb-1.5 mt-4 text-xs uppercase tracking-wider text-slate-400">Largest tables (live rows)</h3>
                  <HBars items={d.database.top_tables_live_rows.map((t) => ({ label: <span className="font-mono">{t.table}</span>, value: t.rows }))} />
                </Card>
              </div>
            </div>

            {d.usage ? (
              <Card title="Product usage (admin only)" subtitle="Privacy-preserving counts: random per-browser id, no cookie, no IP, no user agent stored">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <Stat label="Registered users" value={d.usage.registered_users} hint="excluding the guest demo account" />
                  <Stat label="Active sessions" value={d.usage.active_sessions} />
                  <Stat label="Logins (24 h)" value={d.usage.logins_24h} />
                  <Stat label="Demo sessions (24 h)" value={d.usage.demo_sessions_24h} />
                  <Stat label="Anonymous visitors (24 h)" value={d.usage.anonymous_visitors_24h} />
                  <Stat label="Simulation runs (total)" value={d.usage.simulation_runs_total} />
                  <Stat label="Incidents (total)" value={d.usage.incidents_total} />
                  <Stat label="Security events (24 h)" value={d.usage.security_events_24h} />
                </div>
                <h3 className="mb-1.5 mt-4 text-xs uppercase tracking-wider text-slate-400">Top pages by views (24 h)</h3>
                <HBars items={d.usage.top_pages_24h.map((p) => ({ label: <span className="font-mono">{p.path || "/"}</span>, value: p.views }))} empty="No page views recorded in the last 24 h." />
              </Card>
            ) : (
              <p className="flex items-center gap-2 text-xs text-slate-500"><Lock size={12} aria-hidden="true" /> Product-usage analytics (users, sessions, page views) are visible to administrators only.</p>
            )}
          </>
        );
      }}
    </FetchView>
  );
}
