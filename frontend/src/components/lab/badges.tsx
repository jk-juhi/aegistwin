"use client";
import { CheckCircle2, CircleDot, CircleHelp, Hourglass, XCircle } from "lucide-react";
import { Badge } from "@/components/ui";
import { verdictLabel } from "@/lib/format";
import type { VerdictState } from "./verdict";

export const CATEGORY_LABEL: Record<string, string> = { operational: "Operational", security: "Security", cross_domain: "Cross-domain", inconclusive: "Inconclusive (control)" };

export function CategoryChip({ category }: { category: string | null | undefined }) {
  const tone = category === "operational" ? "ops" : category === "security" ? "sec" : category === "cross_domain" ? "brand" : "slate";
  return <Badge tone={tone} className="shrink-0 whitespace-nowrap">{category ? CATEGORY_LABEL[category] ?? category : "–"}</Badge>;
}

export function StatusBadge({ status }: { status: string }) {
  const tone = status === "running" ? "brand" : status === "completed" ? "ok" : "slate";
  return (
    <Badge tone={tone}>
      {status === "running" && <span className="h-1.5 w-1.5 rounded-full bg-sky-300 pulse-dot" />}
      {status}
    </Badge>
  );
}

export const verdictText = (v: string | null | undefined) => (v ? verdictLabel[v] ?? v.replace(/_/g, " ") : "–");

const STATES: Record<VerdictState, { tone: "ok" | "bad" | "warn" | "slate" | "brand"; label: string; Icon: typeof CheckCircle2 }> = {
  match: { tone: "ok", label: "Match", Icon: CheckCircle2 },
  partial: { tone: "brand", label: "Partial match", Icon: CircleDot },
  mismatch: { tone: "bad", label: "Mismatch", Icon: XCircle },
  pending: { tone: "warn", label: "Pending", Icon: Hourglass },
  not_evaluated: { tone: "slate", label: "Not evaluated", Icon: CircleHelp },
};
export function VerdictBadge({ state }: { state: VerdictState }) {
  const { tone, label, Icon } = STATES[state];
  return (
    <Badge tone={tone} className="whitespace-nowrap">
      <Icon size={12} aria-hidden="true" /> {label}
    </Badge>
  );
}

export function fmtDur(s: number | null | undefined): string {
  if (s === null || s === undefined || Number.isNaN(s)) return "–";
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}
