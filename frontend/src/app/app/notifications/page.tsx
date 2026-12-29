"use client";
import { AlertOctagon, AlertTriangle, CheckCheck, Info } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
import { QueryError } from "@/components/dashboard/common";
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Spinner, Tabs, inputClass } from "@/components/ui";
import { post } from "@/lib/api";
import { cn, fmtTime, timeAgo } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import { useLive } from "@/lib/live";

interface Notif { id: number; ts: number; level: string; title: string; body: string; link: string | null; read: boolean }
type View = "all" | "unread";

const levelTone = (l: string) => (l === "critical" ? "bad" : l === "warning" ? "warn" : "brand");
const LevelIcon = ({ level }: { level: string }) =>
  level === "critical" ? <AlertOctagon size={16} className="text-rose-300" aria-hidden="true" /> : level === "warning" ? <AlertTriangle size={16} className="text-amber-300" aria-hidden="true" /> : <Info size={16} className="text-sky-300" aria-hidden="true" />;

export default function NotificationsPage() {
  const uid = useId();
  const { data, error, loading, reload } = useFetch<{ notifications: Notif[]; unread: number }>("/notifications", { limit: 100 }, { intervalMs: 20000 });
  const { subscribe } = useLive();
  const [view, setView] = useState<View>("all");
  const [level, setLevel] = useState("");
  const [busy, setBusy] = useState<number | "all" | null>(null);
  const [actionError, setActionError] = useState<Error | null>(null);
  const [readNow, setReadNow] = useState<Set<number>>(new Set()); // optimistic

  // new incidents / alarms create notifications on the server – refresh when one arrives
  useEffect(() => subscribe((m) => { if (m.type === "incident" || m.type === "alarm") reload(); }), [subscribe, reload]);

  const items = useMemo(() => (data?.notifications ?? []).map((n) => (readNow.has(n.id) ? { ...n, read: true } : n)), [data, readNow]);
  const levels = useMemo(() => [...new Set(items.map((n) => n.level))].sort(), [items]);
  const unread = items.filter((n) => !n.read).length;
  const shown = items.filter((n) => (view === "all" || !n.read) && (!level || n.level === level));

  const run = async (key: number | "all", fn: () => Promise<unknown>, after: () => void) => {
    setBusy(key);
    setActionError(null);
    try {
      await fn();
      after();
      reload();
    } catch (e) {
      setActionError(e instanceof Error ? e : new Error(String(e)));
    } finally {
      setBusy(null);
    }
  };
  const markOne = (id: number) => run(id, () => post(`/notifications/${id}/read`), () => setReadNow((s) => new Set(s).add(id)));
  const markAll = () => run("all", () => post("/notifications/read-all"), () => setReadNow(new Set(items.map((n) => n.id))));

  return (
    <div>
      <PageHeader
        title="Notifications"
        subtitle="Alarms, high failure-risk indications, security alerts and new incidents raised by the platform. Everything originates from the simulated factory."
        actions={<Button variant="secondary" size="sm" onClick={markAll} disabled={unread === 0 || busy !== null}><CheckCheck size={14} aria-hidden="true" /> Mark all read</Button>}
      />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Tabs<View> tabs={[{ key: "all", label: `All (${items.length})` }, { key: "unread", label: `Unread (${unread})` }]} value={view} onChange={setView} />
          <div className="flex items-center gap-2">
            <label htmlFor={`${uid}-lvl`} className="text-xs text-slate-400">Level</label>
            <select id={`${uid}-lvl`} value={level} onChange={(e) => setLevel(e.target.value)} className={cn(inputClass, "w-auto py-1.5")}>
              <option value="">All levels</option>
              {levels.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </div>
        </div>
        <p className="text-[11px] text-slate-500">The API returns the latest 100 notifications of the last 24 hours that your role may see.</p>
      </div>

      {actionError && <div className="mb-3"><ErrorBox error={actionError} /></div>}

      {loading && !data ? (
        <Spinner />
      ) : error && !data ? (
        <QueryError error={error} what="notifications" retry={reload} />
      ) : shown.length === 0 ? (
        <Empty>
          {items.length === 0
            ? "No notifications in the last 24 hours. They appear when an anomaly alarm starts, a failure risk stays high, a security alert fires or an incident is opened."
            : view === "unread" && !level
              ? "You are all caught up – no unread notifications."
              : "No notification matches the current filters."}
        </Empty>
      ) : (
        <Card pad={false}>
          <ul className="divide-y divide-ink-700/60">
            {shown.map((n) => (
              <li key={n.id} className={cn("flex gap-3 px-4 py-3", !n.read && "bg-sky-500/5")}>
                <span className="mt-0.5 shrink-0"><LevelIcon level={n.level} /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={cn("break-words text-sm text-slate-100", !n.read && "font-semibold")}>{n.title}</span>
                    <Badge tone={levelTone(n.level)}>{n.level}</Badge>
                    {!n.read && <Badge tone="brand">unread</Badge>}
                  </div>
                  {n.body && <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-400">{n.body}</p>}
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    <span className="text-slate-500" title={fmtTime(n.ts, true)}>{fmtTime(n.ts)} · {timeAgo(n.ts)}</span>
                    {n.link && <Link href={n.link} onClick={() => { if (!n.read) void markOne(n.id); }} className="text-brand-300 hover:underline">Open</Link>}
                    {!n.read && <button onClick={() => markOne(n.id)} disabled={busy !== null} className="text-slate-400 hover:text-white disabled:opacity-50">{busy === n.id ? "Marking…" : "Mark read"}</button>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
