"use client";
import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn, sevClass } from "@/lib/format";

export function Card({ title, subtitle, actions, children, className, pad = true }: { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cn("rounded-xl border border-ink-700/70 bg-ink-850/80 shadow-sm", className)}>
      {(title || actions) && (
        <header className="flex items-start justify-between gap-3 border-b border-ink-700/60 px-4 py-3">
          <div>
            {title && <h2 className="text-sm font-semibold tracking-wide text-slate-100">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={pad ? "p-4" : ""}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold text-white">{title}</h1>
        {subtitle && <p className="mt-1 max-w-3xl text-sm text-slate-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Badge({ children, tone = "slate", className }: { children: ReactNode; tone?: "slate" | "ok" | "warn" | "bad" | "brand" | "sec" | "ops"; className?: string }) {
  const t = {
    slate: "bg-slate-500/15 text-slate-300 ring-slate-500/30",
    ok: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
    warn: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
    bad: "bg-rose-500/15 text-rose-300 ring-rose-500/30",
    brand: "bg-sky-500/15 text-sky-300 ring-sky-500/30",
    sec: "bg-violet-500/15 text-violet-300 ring-violet-500/30",
    ops: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
  }[tone];
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset", t, className)}>{children}</span>;
}

export function SeverityBadge({ severity }: { severity: string }) {
  return <span className={cn("inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ring-1 ring-inset", sevClass[severity] ?? sevClass.info)}>{severity}</span>;
}

export function Stat({ label, value, hint, tone = "default" }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "default" | "ok" | "warn" | "bad" }) {
  const c = { default: "text-white", ok: "text-emerald-300", warn: "text-amber-300", bad: "text-rose-300" }[tone];
  return (
    <div className="rounded-xl border border-ink-700/70 bg-ink-850/80 p-4">
      <div className="text-xs uppercase tracking-wider text-slate-400">{label}</div>
      <div className={cn("mt-1 text-2xl font-semibold tabular-nums", c)}>{value}</div>
      {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md" };
const btnBase = "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition disabled:cursor-not-allowed disabled:opacity-50";
const btnVariants = {
  primary: "bg-brand-500 text-white hover:bg-brand-400 shadow-sm shadow-sky-900/40",
  secondary: "border border-ink-600 bg-ink-800 text-slate-100 hover:bg-ink-700",
  ghost: "text-slate-300 hover:bg-ink-800 hover:text-white",
  danger: "bg-rose-600 text-white hover:bg-rose-500",
};
const btnSizes = { sm: "px-2.5 py-1 text-xs", md: "px-4 py-2 text-sm" };
export function btnClass(variant: keyof typeof btnVariants = "primary", size: keyof typeof btnSizes = "md", extra?: string) {
  return cn(btnBase, btnVariants[variant], btnSizes[size], extra);
}
export function Button({ variant = "primary", size = "md", className, ...p }: BtnProps) {
  return <button className={btnClass(variant, size, className)} {...p} />;
}
export function LinkButton({ href, variant = "primary", size = "md", children, className }: { href: string; variant?: keyof typeof btnVariants; size?: keyof typeof btnSizes; children: ReactNode; className?: string }) {
  return (
    <Link href={href} className={btnClass(variant, size, className)}>
      {children}
    </Link>
  );
}

export function Spinner({ label = "Loading…" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 py-6 text-sm text-slate-400">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-ink-600 border-t-brand-400" />
      {label}
    </div>
  );
}

export function ErrorBox({ error, retry }: { error: unknown; retry?: () => void }) {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">
      {msg}
      {retry && (
        <button onClick={retry} className="ml-3 underline">
          Retry
        </button>
      )}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-ink-600 p-6 text-center text-sm text-slate-400">{children}</div>;
}

/** Always-visible honesty label: every number in this product comes from a simulation or a public dataset. */
export function SimBadge({ className }: { className?: string }) {
  return (
    <span title="All assets, telemetry and events in AEGISTWIN are simulated or replayed from public datasets." className={cn("inline-flex items-center gap-1 rounded-full bg-amber-400/10 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-300 ring-1 ring-inset ring-amber-400/30", className)}>
      <span className="h-1.5 w-1.5 rounded-full bg-amber-400" /> Simulated data
    </span>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-slate-300">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}
export const inputClass = "w-full rounded-lg border border-ink-600 bg-ink-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-brand-400 focus:outline-none";

export function Table({ head, children, className }: { head: ReactNode[]; children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto", className)}>
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-ink-700 text-xs uppercase tracking-wider text-slate-400">
            {head.map((h, i) => (
              <th key={i} className="whitespace-nowrap px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-700/60">{children}</tbody>
      </table>
    </div>
  );
}
export const Td = ({ children, className }: { children?: ReactNode; className?: string }) => <td className={cn("px-3 py-2 align-middle", className)}>{children}</td>;

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { key: T; label: string }[]; value: T; onChange: (k: T) => void }) {
  return (
    <div role="tablist" className="flex flex-wrap gap-1 rounded-lg bg-ink-900 p-1">
      {tabs.map((t) => (
        <button key={t.key} role="tab" aria-selected={value === t.key} onClick={() => onChange(t.key)} className={cn("rounded-md px-3 py-1.5 text-sm transition", value === t.key ? "bg-ink-700 text-white" : "text-slate-400 hover:text-white")}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function HealthBar({ value, className }: { value: number | null | undefined; className?: string }) {
  const v = value ?? 0;
  const color = v >= 80 ? "bg-emerald-400" : v >= 55 ? "bg-amber-400" : "bg-rose-400";
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-ink-700", className)} role="meter" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full", color)} style={{ width: `${Math.max(0, Math.min(100, v))}%` }} />
    </div>
  );
}
