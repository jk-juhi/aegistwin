"use client";
import { Check } from "lucide-react";
import Link from "next/link";
import { Button, Card, btnClass } from "@/components/ui";
import { cn } from "@/lib/format";
import type { Launcher } from "./useLauncher";
import type { Run } from "./types";

export const E2E_KEY = "unauthorized_plc_change";
export const E2E_ASSET = "CNC-01";

/**
 * Guided end-to-end demo for the cross-domain scenario. Step completion comes from real state: the latest run of the scenario
 * and whether it has produced an incident yet.
 */
export function E2EGuide({ runs, launcher, running, canLaunch, machineOk, canIncidents }: { runs: Run[]; launcher: Launcher; running: number; canLaunch: boolean; machineOk: boolean; canIncidents: boolean }) {
  const latest = runs.find((r) => r.scenario === E2E_KEY) ?? null;
  const incident = latest?.incidents[0] ?? null;
  const live = latest?.status === "running";
  const busy = launcher.pending === E2E_KEY;
  const limit = launcher.limitReached(running);
  const err = launcher.errors[E2E_KEY];

  const steps: { done: boolean; title: string; body: React.ReactNode }[] = [
    {
      done: !!latest,
      title: "Launch the cross-domain scenario",
      body: (
        <>
          <p>Injects an off-hours login, an unapproved PLC program change, scan-like traffic and then abnormal behaviour on {E2E_ASSET} – all simulated.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={!canLaunch || !machineOk || busy || limit} title={!canLaunch ? "Your role cannot launch cross-domain scenarios" : limit ? "Concurrent scenario limit reached" : undefined} onClick={() => void launcher.launch(E2E_KEY, E2E_ASSET, running)}>
              {busy ? "Launching…" : limit ? "Limit reached" : latest ? "Launch again" : `Launch on ${E2E_ASSET}`}
            </Button>
            {latest && (
              <span className="text-xs text-slate-400">
                Latest run <Link href={`/app/simulation-lab/runs/${latest.id}`} className="font-mono text-brand-300 underline">{latest.id}</Link> · {latest.status}
              </span>
            )}
          </div>
          {err && <p role="alert" className="mt-1.5 text-xs text-rose-300">{err}</p>}
          {!canLaunch && <p className="mt-1.5 text-xs text-slate-500">Your role cannot launch this scenario.</p>}
        </>
      ),
    },
    {
      done: !!latest && (!live || (latest.elapsed_s ?? 0) >= 30),
      title: "Watch the dashboard and the digital twin",
      body: (
        <>
          <p>Within about 30 seconds the machine&apos;s anomaly score and the PLC&apos;s security level should rise. Evidence builds up over the run.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Link href="/app/dashboard" className={btnClass("secondary", "sm")}>Dashboard</Link>
            <Link href="/app/digital-twin" className={btnClass("secondary", "sm")}>Digital twin</Link>
            <Link href="/app/cybersecurity" className={btnClass("secondary", "sm")}>Security events</Link>
          </div>
        </>
      ),
    },
    {
      done: !!incident,
      title: "Open the incident",
      body: (
        <>
          <p>Correlation links the operational and security evidence into one incident. Its verdict should read &quot;possible security incident&quot; – an association, not proof of cause.</p>
          <div className="mt-2">
            {incident ? (
              <Link href={`/app/incidents/${incident.id}`} className={btnClass("secondary", "sm")}>
                Open {incident.id}
              </Link>
            ) : (
              <span className="text-xs text-slate-500">{latest ? "Waiting for the platform to open an incident…" : "Launch the scenario first."}</span>
            )}
            {incident && !canIncidents && <span className="ml-2 text-xs text-slate-500">(your role sees incident summaries only)</span>}
          </div>
        </>
      ),
    },
    {
      done: false,
      title: "Ask the AI analyst",
      body: (
        <>
          <p>Ask for the evidence behind the incident, or for what to check next. Answers cite platform data and are labelled with their limits.</p>
          <div className="mt-2">
            <Link href="/app/ai-analyst" className={btnClass("secondary", "sm")}>Open AI analyst</Link>
          </div>
        </>
      ),
    },
    {
      done: false,
      title: "Compare observed and expected verdict",
      body: (
        <>
          <p>The run page shows what the platform concluded next to what a correct system should conclude for this scenario.</p>
          <div className="mt-2">
            {latest ? <Link href={`/app/simulation-lab/runs/${latest.id}`} className={btnClass("secondary", "sm")}>Open run details</Link> : <span className="text-xs text-slate-500">Launch the scenario first.</span>}
          </div>
        </>
      ),
    },
  ];

  return (
    <Card title="Guided end-to-end demo" subtitle="Five steps through the cross-domain scenario">
      <ol className="space-y-3">
        {steps.map((s, i) => (
          <li key={s.title} className="flex gap-3">
            <span className={cn("mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold", s.done ? "bg-emerald-500/20 text-emerald-300" : "bg-ink-700 text-slate-300")} aria-hidden="true">
              {s.done ? <Check size={13} /> : i + 1}
            </span>
            <div className="min-w-0 text-xs leading-relaxed text-slate-300">
              <h3 className="flex items-center gap-1.5 text-sm font-medium text-slate-100">
                {s.title}
                <span className="sr-only">{s.done ? " (done)" : ""}</span>
              </h3>
              {s.body}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}
