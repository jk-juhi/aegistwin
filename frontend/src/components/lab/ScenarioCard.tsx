"use client";
import { Clock, Lock, Play, Target } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { Button, inputClass } from "@/components/ui";
import { CategoryChip, verdictText } from "./badges";
import type { Launcher } from "./useLauncher";
import type { Scenario } from "./types";

/** UI convenience only: a sensible machine pre-selected per scenario (falls back to the first machine the API lists). */
const DEFAULT_TARGET: Record<string, string> = { bearing_degradation: "CNC-01", cooling_failure: "OVEN-01", pressure_leak: "COMP-01", unauthorized_plc_change: "CNC-01", coincidental_noise: "CONV-02" };
export const defaultTarget = (key: string, machines: { id: string }[]) => {
  const d = DEFAULT_TARGET[key];
  return d && machines.some((m) => m.id === d) ? d : machines[0]?.id ?? "";
};

const NEEDS: Record<string, string> = { operational: "simulate:operational", security: "simulate:security", cross_domain: "simulate:security", inconclusive: "simulate:security" };

export function ScenarioCard({ s, machines, running, launcher, role }: { s: Scenario; machines: { id: string; name: string }[]; running: number; launcher: Launcher; role: string }) {
  const [asset, setAsset] = useState(() => defaultTarget(s.key, machines));
  const selId = useId();
  const busy = launcher.pending === s.key;
  const limit = launcher.limitReached(running);
  const err = launcher.errors[s.key];
  const last = launcher.launched[s.key];
  const disabled = !s.allowed || busy || limit || (s.needs_machine && !asset);
  const reason = !s.allowed ? `Your role (${role}) cannot launch ${s.category.replace("_", "-")} scenarios` : limit ? `Concurrent scenario limit reached (${running} running)` : undefined;

  return (
    <li className="flex flex-col rounded-xl border border-ink-700/70 bg-ink-850/80 p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-100">{s.name}</h3>
        <CategoryChip category={s.category} />
      </div>
      <p className="mt-2 text-xs leading-relaxed text-slate-300">{s.summary}</p>
      <dl className="mt-3 space-y-1.5 text-xs">
        <div className="flex items-center gap-2 text-slate-400">
          <Clock size={13} aria-hidden="true" />
          <dt className="sr-only">Duration</dt>
          <dd>Duration {Math.floor(s.duration_s / 60)} min {s.duration_s % 60} s</dd>
        </div>
        <div className="rounded-lg bg-ink-900 p-2">
          <dt className="text-[11px] uppercase tracking-wide text-slate-500">Expected verdict</dt>
          <dd className="mt-0.5 font-medium text-emerald-300">{verdictText(s.expected_verdict)}</dd>
          <dd className="text-[11px] text-slate-500">what a correct system should conclude</dd>
        </div>
      </dl>

      <div className="mt-auto pt-4">
        {s.needs_machine && (
          <div className="mb-3">
            <label htmlFor={selId} className="mb-1 flex items-center gap-1.5 text-xs text-slate-400">
              <Target size={12} aria-hidden="true" /> Target machine
            </label>
            <select id={selId} className={`${inputClass} py-1.5 text-xs`} value={asset} onChange={(e) => setAsset(e.target.value)} disabled={!s.allowed}>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id} · {m.name}
                </option>
              ))}
            </select>
            {s.category === "cross_domain" && <p className="mt-1 text-[11px] text-slate-500">The PLC that controls this machine is chosen automatically.</p>}
          </div>
        )}
        <Button className="w-full" disabled={disabled} title={reason} onClick={() => void launcher.launch(s.key, s.needs_machine ? asset : null, running)} aria-describedby={err ? `${selId}-err` : undefined}>
          {!s.allowed ? <Lock size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
          {busy ? "Launching…" : !s.allowed ? "Not permitted for your role" : limit ? "Limit reached" : "Launch scenario"}
        </Button>
        {!s.allowed && <p className="mt-1.5 text-[11px] text-slate-500">Needs the <code className="rounded bg-ink-800 px-1">{NEEDS[s.category] ?? "simulate:security"}</code> permission.</p>}
        {limit && s.allowed && <p className="mt-1.5 text-[11px] text-amber-300">Limit reached with {running} running – {launcher.limitMsg || "too many scenarios are running; wait for one to finish or stop it"}</p>}
        {err && !limit && (
          <p id={`${selId}-err`} role="alert" className="mt-1.5 text-xs text-rose-300">
            {err}
          </p>
        )}
        {last && !err && (
          <p role="status" className="mt-1.5 text-xs text-emerald-300">
            Launched <Link href={`/app/simulation-lab/runs/${last.id}`} className="font-mono underline">{last.id}</Link>
          </p>
        )}
      </div>
    </li>
  );
}
