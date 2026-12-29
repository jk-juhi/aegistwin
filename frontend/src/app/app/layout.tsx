"use client";
import { Activity, BarChart3, Boxes, Bot, Brain, Cloud, Cpu, FlaskConical, LayoutDashboard, LogOut, Menu, Settings, ShieldAlert, Siren, Wrench, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { FeedbackButton } from "@/components/FeedbackButton";
import { Logo } from "@/components/Logo";
import { NotificationsBell } from "@/components/NotificationsBell";
import { Tour } from "@/components/Tour";
import { SimBadge, Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/format";
import { LiveProvider, useLive } from "@/lib/live";

const NAV: { href: string; label: string; icon: typeof Activity; perm?: string | string[]; tour: string }[] = [
  { href: "/app/dashboard", label: "Dashboard", icon: LayoutDashboard, perm: "read:ops", tour: "nav-dashboard" },
  { href: "/app/digital-twin", label: "Digital Twin", icon: Boxes, perm: "read:ops", tour: "nav-twin" },
  { href: "/app/machines", label: "Machines", icon: Cpu, perm: "read:ops", tour: "nav-machines" },
  { href: "/app/predictive-maintenance", label: "Predictive Maintenance", icon: Wrench, perm: "read:ops", tour: "nav-pdm" },
  { href: "/app/cybersecurity", label: "Cybersecurity", icon: ShieldAlert, perm: "read:security", tour: "nav-security" },
  { href: "/app/intelligence", label: "Cross-domain Intelligence", icon: Brain, perm: "read:incidents", tour: "nav-intel" },
  { href: "/app/incidents", label: "Incidents", icon: Siren, perm: "read:incident_summary", tour: "nav-incidents" },
  { href: "/app/simulation-lab", label: "Simulation Lab", icon: FlaskConical, perm: ["simulate:operational", "simulate:security"], tour: "nav-lab" },
  { href: "/app/ai-analyst", label: "AI Analyst", icon: Bot, perm: "read:ops", tour: "nav-analyst" },
  { href: "/app/cloud", label: "Cloud", icon: Cloud, perm: "read:ops", tour: "nav-cloud" },
  { href: "/app/analytics", label: "Analytics & Models", icon: BarChart3, perm: "read:ops", tour: "nav-analytics" },
  { href: "/app/settings", label: "Settings", icon: Settings, tour: "nav-settings" },
];

function LiveChip() {
  const { status, frame } = useLive();
  const tone = status === "open" ? "text-emerald-300" : status === "connecting" ? "text-amber-300" : "text-rose-300";
  const dot = status === "open" ? "bg-emerald-400 pulse-dot" : status === "connecting" ? "bg-amber-400" : "bg-rose-400";
  const label = status === "open" ? "Live" : status === "connecting" ? "Connecting…" : "Offline";
  return (
    <span data-tour="live-chip" className={cn("hidden items-center gap-1.5 rounded-full bg-ink-800 px-2.5 py-1 text-xs sm:inline-flex", tone)} title={frame ? `Last frame ${new Date(frame.ts * 1000).toLocaleTimeString()}` : "No data yet"}>
      <span className={cn("h-2 w-2 rounded-full", dot)} /> {label}
    </span>
  );
}

/** Set while the user is signing out on purpose, so the auth guard does not bounce them to /login?next=… on the way to the home page. */
const leaving = { current: false };

function Shell({ children }: { children: ReactNode }) {
  const { user, can, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);

  const allowed = (p?: string | string[]) => !p || (Array.isArray(p) ? p.some(can) : can(p));
  const nav = NAV.filter((n) => allowed(n.perm));

  return (
    <div className="flex min-h-screen">
      <aside className={cn("fixed inset-y-0 left-0 z-30 w-64 transform border-r border-ink-700/70 bg-ink-900 transition-transform lg:sticky lg:top-0 lg:h-screen lg:shrink-0 lg:translate-x-0 lg:overflow-y-auto", open ? "translate-x-0" : "-translate-x-full")} aria-label="Main navigation">
        <div className="flex h-14 items-center justify-between px-4">
          <Link href="/app/dashboard"><Logo /></Link>
          <button className="rounded p-1 text-slate-400 lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X size={18} /></button>
        </div>
        <nav className="space-y-0.5 px-2 py-2">
          {nav.map(({ href, label, icon: Icon, tour }) => {
            const active = pathname === href || pathname.startsWith(href + "/");
            return (
              <Link key={href} href={href} data-tour={tour} aria-current={active ? "page" : undefined} className={cn("flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition", active ? "bg-brand-500/15 text-white ring-1 ring-inset ring-brand-400/30" : "text-slate-300 hover:bg-ink-800 hover:text-white")}>
                <Icon size={16} className={active ? "text-brand-300" : "text-slate-500"} /> {label}
              </Link>
            );
          })}
        </nav>
        <div className="absolute inset-x-0 bottom-0 border-t border-ink-700/70 p-3 text-[11px] leading-relaxed text-slate-500">
          Demo environment. All machines, telemetry and events are <b className="text-amber-300">simulated</b> or replayed from public datasets.
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-20 bg-black/60 lg:hidden" onClick={() => setOpen(false)} aria-hidden="true" />}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-3 border-b border-ink-700/70 bg-ink-950/90 px-4 backdrop-blur">
          <div className="flex items-center gap-3">
            <button className="rounded p-1.5 text-slate-300 hover:bg-ink-800 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={18} /></button>
            <SimBadge />
            <LiveChip />
          </div>
          <div className="flex items-center gap-1.5">
            <button onClick={() => window.dispatchEvent(new CustomEvent("aegis:start-tour"))} className="hidden rounded-lg px-2.5 py-1.5 text-xs text-slate-300 hover:bg-ink-800 hover:text-white sm:block">Take the tour</button>
            <FeedbackButton />
            <NotificationsBell />
            <div className="ml-2 hidden text-right leading-tight sm:block">
              <div className="text-sm text-white">{user?.name}</div>
              <div className="text-[11px] capitalize text-slate-400">{user?.role}{user?.is_demo ? " · guest demo" : ""}</div>
            </div>
            <button onClick={async () => { leaving.current = true; await logout(); router.push("/"); }} className="rounded-lg p-2 text-slate-300 hover:bg-ink-800 hover:text-white" aria-label="Sign out" title="Sign out"><LogOut size={16} /></button>
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-[1500px] flex-1 p-4 lg:p-6">{children}</main>
      </div>
      <Tour />
    </div>
  );
}

export default function AppLayout({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (user) leaving.current = false;
    if (!loading && !user && !leaving.current) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [loading, user, router, pathname]);
  if (loading || !user) return <div className="flex min-h-screen items-center justify-center"><Spinner label="Checking your session…" /></div>;
  return (
    <LiveProvider>
      <Shell>{children}</Shell>
    </LiveProvider>
  );
}
