"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Lock, Play, Check, X } from "lucide-react";
import { Badge, Button, Card, Empty, ErrorBox, Field, inputClass, Table, Td } from "@/components/ui";
import { patch, post } from "@/lib/api";
import { fmtTime } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import { CancelButton, Dialog, FetchView, Note, statusBadge } from "./common";
import type { MaintRecord, PdmRow } from "./types";

export interface Prefill { asset_id: string; source: "model_recommendation"; nonce: number }

const KINDS = [
  { v: "inspection", l: "Inspection" },
  { v: "preventive", l: "Preventive" },
  { v: "corrective", l: "Corrective" },
] as const;
const SOURCES = [
  { v: "manual", l: "Manual" },
  { v: "model_recommendation", l: "Model recommendation" },
  { v: "incident", l: "Incident" },
] as const;
const STATUS_FILTERS = ["all", "scheduled", "in_progress", "completed", "cancelled"] as const;

const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export function PdmWorkOrders({ machines, canWrite, role, prefill }: { machines: PdmRow[]; canWrite: boolean; role: string; prefill: Prefill | null }) {
  const [filter, setFilter] = useState<(typeof STATUS_FILTERS)[number]>("all");
  const list = useFetch<{ records: MaintRecord[] }>("/maintenance", { status: filter === "all" ? undefined : filter }, { intervalMs: 10000 });
  const [notice, setNotice] = useState<string | null>(null);
  const [act, setAct] = useState<{ rec: MaintRecord; status: "in_progress" | "completed" | "cancelled" } | null>(null);

  return (
    <div className="space-y-4">
      <Note tone="sim">Work orders are stored in this demo's database and relate to <b>simulated</b> machines. Completing a preventive or corrective order resets tool wear on the simulated machine; nothing real is touched.</Note>
      {!canWrite && (
        <div role="status" className="flex items-start gap-3 rounded-lg border border-ink-600 bg-ink-900/60 p-3 text-sm text-slate-300">
          <Lock size={16} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
          <div>Read-only for your role (<b className="capitalize">{role}</b>). Creating and updating work orders needs the <code className="font-mono text-xs">write:maintenance</code> permission (engineer or admin).</div>
        </div>
      )}
      {notice && <div role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">{notice}</div>}
      {canWrite && <CreateForm machines={machines} prefill={prefill} onCreated={(r) => { setNotice(`Work order #${r.id} created for ${r.asset_id}.`); list.reload(); }} />}

      <Card
        title="Work orders"
        subtitle="Latest 200 records. Refreshes every 10 s."
        pad={false}
      >
        <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1 border-b border-ink-700/60 px-4 py-2">
          {STATUS_FILTERS.map((s) => (
            <button key={s} aria-pressed={filter === s} onClick={() => setFilter(s)} className={`rounded-md px-2 py-1 text-xs ${filter === s ? "bg-ink-700 text-white" : "text-slate-400 hover:text-white"}`}>{s.replace("_", " ")}</button>
          ))}
        </div>
        <FetchView state={list} what="work orders">
          {(d) =>
            d.records.length === 0 ? (
              <div className="p-4"><Empty>No work orders{filter !== "all" ? ` with status “${filter.replace("_", " ")}”` : " yet"}.{canWrite ? " Create the first one above." : ""}</Empty></div>
            ) : (
              <Table head={["ID", "Machine", "Kind", "Status", "Scheduled", "Completed", "Source", "Notes", ...(canWrite ? ["Actions"] : [])]}>
                {d.records.map((r) => (
                  <tr key={r.id} className="hover:bg-ink-800/50">
                    <Td className="tabular-nums text-slate-400">#{r.id}</Td>
                    <Td><Link href={`/app/machines/${r.asset_id}`} className="font-mono text-xs text-slate-200 hover:text-brand-300 hover:underline">{r.asset_id}</Link></Td>
                    <Td className="capitalize">{r.kind}</Td>
                    <Td>{statusBadge(r.status)}</Td>
                    <Td className="whitespace-nowrap text-xs text-slate-300">{fmtTime(r.scheduled_for, true)}</Td>
                    <Td className="whitespace-nowrap text-xs text-slate-300">{fmtTime(r.completed_at, true)}</Td>
                    <Td className="whitespace-nowrap"><Badge tone={r.source === "model_recommendation" ? "brand" : "slate"}>{r.source.replace("_", " ")}</Badge></Td>
                    <Td className="max-w-48 truncate text-xs text-slate-400"><span title={r.notes}>{r.notes || "–"}</span></Td>
                    {canWrite && (
                      <Td>
                        <div className="flex gap-1">
                          {r.status === "scheduled" && <Button size="sm" variant="secondary" onClick={() => setAct({ rec: r, status: "in_progress" })} aria-label={`Start work order ${r.id}`}><Play size={12} /> Start</Button>}
                          {(r.status === "scheduled" || r.status === "in_progress") && <Button size="sm" variant="secondary" onClick={() => setAct({ rec: r, status: "completed" })} aria-label={`Complete work order ${r.id}`}><Check size={12} /> Complete</Button>}
                          {(r.status === "scheduled" || r.status === "in_progress") && <Button size="sm" variant="ghost" onClick={() => setAct({ rec: r, status: "cancelled" })} aria-label={`Cancel work order ${r.id}`}><X size={12} /> Cancel</Button>}
                        </div>
                      </Td>
                    )}
                  </tr>
                ))}
              </Table>
            )
          }
        </FetchView>
      </Card>

      <StatusDialog act={act} onClose={() => setAct(null)} onDone={(msg) => { setAct(null); setNotice(msg); list.reload(); }} />
    </div>
  );
}

function CreateForm({ machines, prefill, onCreated }: { machines: PdmRow[]; prefill: Prefill | null; onCreated: (r: MaintRecord) => void }) {
  const [asset, setAsset] = useState("");
  const [kind, setKind] = useState<(typeof KINDS)[number]["v"]>("inspection");
  const [source, setSource] = useState<(typeof SOURCES)[number]["v"]>("manual");
  const [when, setWhen] = useState(() => localInput(new Date(Date.now() + 3600_000)));
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!prefill) return;
    setAsset(prefill.asset_id);
    setSource(prefill.source);
    ref.current?.scrollIntoView({ block: "nearest" });
  }, [prefill]);
  const effectiveAsset = asset || machines[0]?.asset_id || "";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const ts = new Date(when).getTime() / 1000;
      const r = await post<MaintRecord>("/maintenance", { asset_id: effectiveAsset, kind, source, notes, scheduled_for: Number.isFinite(ts) ? ts : undefined });
      setNotes("");
      onCreated(r);
    } catch (x) {
      setErr(x);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={ref}>
      <Card title="New work order" subtitle={prefill ? `Pre-filled from the fleet ranking for ${prefill.asset_id} (source: model recommendation). Review before saving.` : "Schedule an inspection or maintenance task for a simulated machine."}>
        <form onSubmit={submit} className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <Field label="Machine">
            <select className={inputClass} value={effectiveAsset} onChange={(e) => setAsset(e.target.value)} required>
              {machines.map((m) => <option key={m.asset_id} value={m.asset_id}>{m.asset_id} · {m.name}</option>)}
            </select>
          </Field>
          <Field label="Kind">
            <select className={inputClass} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
              {KINDS.map((k) => <option key={k.v} value={k.v}>{k.l}</option>)}
            </select>
          </Field>
          <Field label="Scheduled for" hint="Your local time">
            <input type="datetime-local" className={inputClass} value={when} onChange={(e) => setWhen(e.target.value)} required />
          </Field>
          <Field label="Source">
            <select className={inputClass} value={source} onChange={(e) => setSource(e.target.value as typeof source)}>
              {SOURCES.map((k) => <option key={k.v} value={k.v}>{k.l}</option>)}
            </select>
          </Field>
          <div className="md:col-span-4">
            <Field label="Notes" hint={`${notes.length}/2000`}>
              <textarea className={inputClass} rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What should be checked or done?" />
            </Field>
          </div>
          {err ? <div className="md:col-span-4"><ErrorBox error={err} /></div> : null}
          <div className="md:col-span-4">
            <Button type="submit" disabled={busy || !effectiveAsset}>{busy ? "Saving…" : "Create work order"}</Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

const VERB = { in_progress: "Start", completed: "Complete", cancelled: "Cancel" } as const;

function StatusDialog({ act, onClose, onDone }: { act: { rec: MaintRecord; status: "in_progress" | "completed" | "cancelled" } | null; onClose: () => void; onDone: (msg: string) => void }) {
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  useEffect(() => { setNotes(act?.rec.notes ?? ""); setErr(null); }, [act]);
  if (!act) return <Dialog open={false} onClose={onClose} title="Update work order">{null}</Dialog>;
  const { rec, status } = act;
  const resets = status === "completed" && (rec.kind === "preventive" || rec.kind === "corrective");
  const go = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await patch<MaintRecord>(`/maintenance/${rec.id}`, { status, ...(notes !== rec.notes ? { notes } : {}) });
      onDone(`Work order #${rec.id} is now ${status.replace("_", " ")}.${r.effect ? ` (${r.effect})` : ""}`);
    } catch (x) {
      setErr(x);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={`${VERB[status]} work order #${rec.id}?`}
      footer={<><CancelButton onClick={onClose}>Keep as is</CancelButton><Button variant={status === "cancelled" ? "danger" : "primary"} onClick={go} disabled={busy}>{busy ? "Saving…" : `${VERB[status]} order`}</Button></>}
    >
      <p>{rec.kind} · <span className="font-mono">{rec.asset_id}</span> · currently {rec.status.replace("_", " ")}.</p>
      {resets && <Note tone="sim">Completing a {rec.kind} order performs <b>simulated</b> maintenance: tool wear on {rec.asset_id} is reset and injected faults are cleared. The action is audited.</Note>}
      <Field label="Notes (optional)">
        <textarea className={inputClass} rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      {err ? <ErrorBox error={err} /> : null}
    </Dialog>
  );
}
