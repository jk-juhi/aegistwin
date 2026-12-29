"use client";
import { Check, ChevronRight, FlaskConical, MessageSquare } from "lucide-react";
import { useState } from "react";
import { Badge, Button, ErrorBox, inputClass } from "@/components/ui";
import { post } from "@/lib/api";
import { cn, fmtTime } from "@/lib/format";
import type { IncidentAction } from "./types";
import { statusLabel } from "./util";

const CHAIN = ["open", "investigating", "contained", "resolved"] as const;

/** Containment actions the API accepts (backend/api/incidents.py CONTAINMENT) – all SIMULATED. */
const CONTAINMENT: { key: string; label: string; what: string }[] = [
  { key: "isolate_segment", label: "Isolate OT network segment", what: "Would cut the affected OT segment off from the rest of the network. Simulated: only a log entry (and, for a simulated scenario, the scenario stops)." },
  { key: "disable_account", label: "Disable the affected account", what: "Would disable the user account seen in the evidence. Simulated: nothing is disabled." },
  { key: "block_source_ip", label: "Block the source IP at the firewall", what: "Would add a firewall rule for the source address. Simulated: no firewall exists or is touched." },
  { key: "switch_machine_safe_mode", label: "Switch the affected machine to a safe state", what: "Would put the machine into a safe state. Simulated: only the scenario's injected faults are cleared." },
];

export function StatusStepper({ status }: { status: string }) {
  const idx = CHAIN.indexOf(status as (typeof CHAIN)[number]);
  return (
    <ol className="flex flex-wrap items-center gap-1.5" aria-label="Incident workflow">
      {CHAIN.map((s, i) => {
        const done = idx > i, cur = idx === i;
        return (
          <li key={s} className="flex items-center gap-1.5" aria-current={cur ? "step" : undefined}>
            <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset", cur ? "bg-brand-500/20 text-sky-200 ring-sky-400/50" : done ? "bg-emerald-500/10 text-emerald-300 ring-emerald-500/30" : "bg-ink-800 text-slate-400 ring-ink-600")}>
              {done && <Check size={12} aria-hidden />}{statusLabel(s)}{cur && <span className="sr-only"> (current)</span>}
            </span>
            {i < CHAIN.length - 1 && <ChevronRight size={14} className="text-slate-600" aria-hidden />}
          </li>
        );
      })}
      {status === "false_positive" && <li><Badge>false positive</Badge></li>}
    </ol>
  );
}

export function IncidentWorkflow({ id, status, actions, canWrite, scenarioId, onChanged }: { id: string; status: string; actions: IncidentAction[]; canWrite: boolean; scenarioId: string | null; onChanged: () => void }) {
  const [note, setNote] = useState("");
  const [comment, setComment] = useState("");
  const [action, setAction] = useState(CONTAINMENT[0].key);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  const run = async (what: string, fn: () => Promise<string | void>) => {
    setBusy(what); setErr(null); setOkMsg(null);
    try {
      const m = await fn();
      if (m) setOkMsg(m);
      onChanged();
    } catch (e) { setErr(e); } finally { setBusy(null); }
  };

  const idx = CHAIN.indexOf(status as (typeof CHAIN)[number]);
  const next = idx >= 0 && idx < CHAIN.length - 1 ? CHAIN[idx + 1] : null;
  const chosen = CONTAINMENT.find((c) => c.key === action)!;
  const log = [...actions].sort((a, b) => (a.ts < b.ts ? 1 : -1));

  return (
    <div className="space-y-6">
      {err ? <ErrorBox error={err} /> : null}
      {okMsg && <div role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-sm text-emerald-200">{okMsg}</div>}

      <section aria-labelledby="wf-status">
        <h3 id="wf-status" className="text-sm font-semibold text-slate-100">Status</h3>
        <div className="mt-2"><StatusStepper status={status} /></div>
        {canWrite ? (
          <div className="no-print mt-3 space-y-2">
            <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="Optional note for the status change (recorded in the log)" aria-label="Status change note" />
            <div className="flex flex-wrap gap-2">
              {next && <Button size="sm" disabled={!!busy} onClick={() => run("status", async () => { await post(`/incidents/${id}/status`, { status: next, note }); setNote(""); })}>Move to “{statusLabel(next)}”</Button>}
              {(["open", "investigating", "contained", "resolved", "false_positive"] as const).filter((s) => s !== status && s !== next).map((s) => (
                <Button key={s} size="sm" variant="secondary" disabled={!!busy} onClick={() => run("status", async () => { await post(`/incidents/${id}/status`, { status: s, note }); setNote(""); })}>{s === "false_positive" ? "Mark false positive" : s === "open" ? "Re-open" : `Set ${statusLabel(s)}`}</Button>
              ))}
            </div>
          </div>
        ) : <p className="mt-2 text-xs text-slate-400">Your role can read incidents but not change them (needs <code>write:incidents</code>).</p>}
      </section>

      <section aria-labelledby="wf-contain" className="rounded-lg border border-amber-400/30 bg-amber-400/5 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 id="wf-contain" className="text-sm font-semibold text-slate-100">Containment</h3>
          <Badge tone="warn"><FlaskConical size={11} aria-hidden /> SIMULATED</Badge>
        </div>
        <p className="mt-1.5 text-xs text-amber-100/90">
          These actions are <b>simulated</b>. AEGISTWIN never touches a real network, firewall, account or machine. A simulated containment is recorded in the incident log and the audit trail (who, when, which action), moves an open/investigating incident to “contained”{scenarioId ? <>, and stops the simulation that produced this incident (<span className="font-mono">{scenarioId}</span>)</> : null}. In a real plant, containment needs explicit authorisation from the site security lead and plant operations (safety impact).
        </p>
        {canWrite ? (
          <div className="no-print mt-3 space-y-2.5">
            <label className="block text-sm"><span className="mb-1 block text-slate-300">Simulated action</span>
              <select className={inputClass} value={action} onChange={(e) => setAction(e.target.value)}>
                {CONTAINMENT.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            </label>
            <p className="text-xs text-slate-400">{chosen.what}</p>
            <label className="flex items-start gap-2 text-xs text-slate-300">
              <input type="checkbox" className="mt-0.5" checked={ack} onChange={(e) => setAck(e.target.checked)} />
              <span>I understand this is a <b>simulated</b> action and that real containment requires site authorisation.</span>
            </label>
            <Button size="sm" variant="secondary" disabled={!ack || !!busy} onClick={() => run("contain", async () => { const r = await post<{ effect: string }>(`/incidents/${id}/containment`, { action, authorization_ack: ack }); setAck(false); return `Simulated containment recorded: ${chosen.label} – ${r.effect}.`; })}>{busy === "contain" ? "Recording…" : "Run simulated containment"}</Button>
          </div>
        ) : <p className="mt-2 text-xs text-slate-400">Your role cannot run (simulated) containment.</p>}
      </section>

      <section aria-labelledby="wf-comment">
        <h3 id="wf-comment" className="flex items-center gap-1.5 text-sm font-semibold text-slate-100"><MessageSquare size={14} aria-hidden /> Comments &amp; activity log</h3>
        {canWrite && (
          <form className="no-print mt-2 flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); if (comment.trim()) void run("comment", async () => { await post(`/incidents/${id}/comment`, { text: comment.trim() }); setComment(""); }); }}>
            <textarea className={cn(inputClass, "min-h-[44px] flex-1")} rows={2} maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Add an investigation note…" aria-label="New comment" />
            <Button type="submit" size="sm" disabled={!comment.trim() || !!busy} className="self-start">Add comment</Button>
          </form>
        )}
        {log.length === 0 ? <p className="mt-2 text-xs text-slate-500">No activity recorded yet.</p> : (
          <ul className="mt-3 space-y-2">
            {log.map((a) => (
              <li key={a.id} className="rounded-lg border border-ink-700 bg-ink-900/50 p-2.5 text-sm">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <Badge tone={a.action === "comment" ? "slate" : a.simulated ? "warn" : "brand"}>{a.action.replace(/_/g, " ")}</Badge>
                  {a.simulated && !a.action.startsWith("simulated") && <Badge tone="warn">simulated</Badge>}
                  <span>{a.user}</span><span>·</span><time dateTime={a.ts}>{fmtTime(a.ts, true)}</time>
                </div>
                <p className="mt-1 whitespace-pre-wrap break-words text-slate-200">{a.detail}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
