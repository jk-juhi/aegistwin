"use client";
import { AlertTriangle, CheckCircle2, ShieldAlert, Siren } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Card, Empty, SeverityBadge, Tabs } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { cn, fmtTime, timeAgo, verdictLabel } from "@/lib/format";
import { useLive, type LiveAlarm, type LiveMessage } from "@/lib/live";
import { AssetRef } from "./common";
import type { IncidentSummary } from "./Kpis";

interface FeedItem {
  key: string;
  ts: number | null; // epoch seconds
  kind: "alarm" | "security" | "incident";
  icon: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  asset?: string | null;
  severity?: string;
}

type Filter = "all" | "alarm" | "incident" | "security";
const CAP = 60;

/** Live activity feed: WebSocket alarms + security_event + incident messages merged, newest first. */
export function ActivityFeed({ incidents }: { incidents: IncidentSummary[] | null }) {
  const { alarms, messages, subscribe } = useLive();
  const { can } = useAuth();
  const [filter, setFilter] = useState<Filter>("all");
  // arrival time of messages that carry no timestamp of their own (incident updates)
  const arrivals = useRef(new WeakMap<object, number>());
  useEffect(() => subscribe((m) => arrivals.current.set(m, Date.now() / 1000)), [subscribe]);

  const items = useMemo(() => {
    const out: FeedItem[] = [];
    alarms.forEach((a: LiveAlarm, i) => {
      out.push({
        key: `alarm-${a.asset_id}-${a.state}-${a.ts}-${i}`,
        ts: a.ts,
        kind: "alarm",
        icon: a.state === "start" ? <AlertTriangle size={14} className="text-rose-300" /> : <CheckCircle2 size={14} className="text-emerald-300" />,
        title: a.state === "start" ? "Anomaly alarm started" : "Anomaly alarm cleared",
        detail: `peak score ${a.peak.toFixed(2)}${a.pattern ? ` · pattern most similar to: ${a.pattern}` : ""}`,
        asset: a.asset_id,
      });
    });
    const seenIncidents = new Set<string>();
    messages.forEach((m: LiveMessage, i) => {
      if (m.type === "security_event") {
        const e = m.event as { id?: string; ts?: number; asset_id?: string; severity?: string; title?: string; source?: string } | undefined;
        if (!e) return;
        out.push({ key: `sec-${e.id ?? i}`, ts: e.ts ?? null, kind: "security", icon: <ShieldAlert size={14} className="text-violet-300" />, title: <Link href="/app/cybersecurity" className="hover:underline">{e.title ?? "Security event"}</Link>, detail: e.source ? `source: ${e.source}` : undefined, asset: e.asset_id, severity: e.severity });
      } else if (m.type === "incident") {
        const inc = m.incident as { id?: string; title?: string; severity?: string; verdict?: string; status?: string; primary_asset_id?: string | null } | undefined;
        if (!inc?.id || seenIncidents.has(inc.id)) return; // incident updates are re-broadcast; show the newest per incident
        seenIncidents.add(inc.id);
        const polled = incidents?.find((x) => x.id === inc.id);
        const ts = arrivals.current.get(m) ?? (polled ? new Date(polled.updated_at).getTime() / 1000 : null);
        out.push({
          key: `inc-${inc.id}`,
          ts,
          kind: "incident",
          icon: <Siren size={14} className="text-amber-300" />,
          title: (
            <Link href={can("read:incidents") ? `/app/incidents/${inc.id}` : "/app/incidents"} className="hover:underline">
              {inc.id}: {inc.title}
            </Link>
          ),
          detail: `incident update · ${verdictLabel[inc.verdict ?? ""] ?? inc.verdict ?? ""} · status ${inc.status ?? "–"}`,
          asset: inc.primary_asset_id,
          severity: inc.severity,
        });
      }
    });
    out.sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0));
    return out;
  }, [alarms, messages, incidents, can]);

  const shown = items.filter((i) => filter === "all" || i.kind === filter).slice(0, CAP);
  const tabs: { key: Filter; label: string }[] = [
    { key: "all", label: "All" },
    { key: "alarm", label: "Alarms" },
    { key: "incident", label: "Incidents" },
    ...(can("read:security") ? [{ key: "security" as Filter, label: "Security" }] : []),
  ];

  return (
    <Card title="Live activity" subtitle="Alarms, security events and incidents as they arrive over the live connection (this session)" pad={false}>
      <div className="border-b border-ink-700/60 p-2">
        <Tabs tabs={tabs} value={filter} onChange={setFilter} />
      </div>
      {shown.length === 0 ? (
        <div className="p-3">
          <Empty>No events received since the live connection opened. Alarms, security events and incidents appear here as they are raised (a scenario from the Simulation Lab will produce some).</Empty>
        </div>
      ) : (
        <ul className="max-h-[22rem] divide-y divide-ink-700/50 overflow-y-auto" aria-live="off">
          {shown.map((it) => (
            <li key={it.key} className="flex gap-2.5 px-3 py-2 text-sm">
              <span className="mt-0.5 shrink-0">{it.icon}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <span className={cn("min-w-0 break-words text-slate-100", it.kind === "alarm" && "font-medium")}>{it.title}</span>
                  {it.severity && <SeverityBadge severity={it.severity} />}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-400">
                  {it.asset && <AssetRef id={it.asset} />}
                  {it.detail && <span className="break-words">{it.detail}</span>}
                  <span className="text-slate-500" title={it.ts ? fmtTime(it.ts, true) : undefined}>
                    {it.ts ? `${fmtTime(it.ts)} · ${timeAgo(it.ts)}` : "time n/a"}
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
