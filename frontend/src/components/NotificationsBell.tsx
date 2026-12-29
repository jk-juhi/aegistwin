"use client";
import { Bell } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { post } from "@/lib/api";
import { cn, timeAgo } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import { useLive } from "@/lib/live";

interface Notif { id: number; ts: number; level: string; title: string; body: string; link: string | null; read: boolean }

export function NotificationsBell() {
  const { data, reload } = useFetch<{ notifications: Notif[] }>("/notifications", undefined, { intervalMs: 20000 });
  const { subscribe } = useLive();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => subscribe((m) => { if (m.type === "incident" || m.type === "alarm") reload(); }), [subscribe, reload]);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const items = data?.notifications ?? [];
  const unread = items.filter((n) => !n.read).length;
  const markAll = async () => { await post("/notifications/read-all"); reload(); };
  const markOne = async (id: number) => { await post(`/notifications/${id}/read`); reload(); };

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} aria-expanded={open} className="relative rounded-lg p-2 text-slate-300 hover:bg-ink-800 hover:text-white">
        <Bell size={18} />
        {unread > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-96 max-w-[90vw] rounded-xl border border-ink-600 bg-ink-850 shadow-2xl">
          <div className="flex items-center justify-between border-b border-ink-700 px-4 py-2.5">
            <span className="text-sm font-semibold text-white">Notifications</span>
            <button onClick={markAll} className="text-xs text-brand-300 hover:underline" disabled={!unread}>Mark all read</button>
          </div>
          <ul className="max-h-96 divide-y divide-ink-700/60 overflow-y-auto">
            {items.length === 0 && <li className="p-4 text-sm text-slate-400">No notifications yet.</li>}
            {items.slice(0, 20).map((n) => (
              <li key={n.id} className={cn("px-4 py-3 text-sm", !n.read && "bg-sky-500/5")}>
                <div className="flex items-start justify-between gap-2">
                  <span className={cn("font-medium", n.level === "critical" ? "text-rose-300" : n.level === "warning" ? "text-amber-300" : "text-slate-100")}>{n.title}</span>
                  <span className="shrink-0 text-[11px] text-slate-500">{timeAgo(n.ts)}</span>
                </div>
                <p className="mt-0.5 line-clamp-2 text-xs text-slate-400">{n.body}</p>
                <div className="mt-1.5 flex gap-3 text-xs">
                  {n.link && <Link href={n.link} onClick={() => { setOpen(false); if (!n.read) void markOne(n.id); }} className="text-brand-300 hover:underline">Open</Link>}
                  {!n.read && <button onClick={() => markOne(n.id)} className="text-slate-400 hover:text-white">Mark read</button>}
                </div>
              </li>
            ))}
          </ul>
          <Link href="/app/notifications" onClick={() => setOpen(false)} className="block border-t border-ink-700 px-4 py-2 text-center text-xs text-brand-300 hover:bg-ink-800">View all</Link>
        </div>
      )}
    </div>
  );
}
