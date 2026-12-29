"use client";
import Link from "next/link";
import { Badge } from "./ui";
import { cn } from "@/lib/format";

/** Machine operating status. `warmingUp` = the engine is deliberately not scoring this machine for a few seconds after start-up. */
export function StatusPill({ status, warmingUp }: { status: string | null | undefined; warmingUp?: boolean }) {
  if (!status) return <Badge>–</Badge>;
  if (warmingUp) return <Badge tone="brand" className="">warming up</Badge>;
  const tone = status === "running" ? "ok" : status === "idle" ? "slate" : status === "maintenance" ? "brand" : "bad";
  return <Badge tone={tone}>{status}</Badge>;
}

export function RiskBadge({ band, value }: { band: string | null | undefined; value?: number | null }) {
  const tone = band === "high" ? "bad" : band === "medium" ? "warn" : band === "low" ? "ok" : "slate";
  return <Badge tone={tone}>{band ?? "–"}{value !== undefined && value !== null ? ` · ${(value * 100).toFixed(0)}%` : ""}</Badge>;
}

export function AlarmDot({ active, className }: { active: boolean; className?: string }) {
  return <span role="img" aria-label={active ? "alarm active" : "no alarm"} title={active ? "Anomaly alarm active" : "No alarm"} className={cn("inline-block h-2.5 w-2.5 rounded-full", active ? "bg-rose-400 pulse-dot" : "bg-emerald-500/60", className)} />;
}

export function AssetLink({ id, name, machine = true }: { id: string; name?: string; machine?: boolean }) {
  const inner = <><span className="font-mono text-xs text-slate-300">{id}</span>{name && <span className="ml-1.5 text-slate-400">{name}</span>}</>;
  return machine && /^(CNC|CONV|ROBOT|PRESS|OVEN|COMP|PACK|PUMP|MILL|LATHE)/.test(id) ? <Link href={`/app/machines/${id}`} className="hover:text-white hover:underline">{inner}</Link> : <span>{inner}</span>;
}
