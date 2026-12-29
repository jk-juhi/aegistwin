"use client";
import { useMemo, useState } from "react";
import { AlertTriangle, Check, History, Lock, RefreshCw, Rocket, Undo2, X } from "lucide-react";
import { Badge, Button, Card, Empty, ErrorBox, Field, inputClass } from "@/components/ui";
import { ApiError, post } from "@/lib/api";
import { fmtTime } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import { useFetch } from "@/lib/hooks";
import { CancelButton, Dialog, FetchView, Note, statusBadge } from "./common";
import { Metrics, versionRole } from "./models-tab";
import type { Gate, ModelInfo, RetrainJob } from "./types";

type Pending =
  | { kind: "promote"; model: string; version: string }
  | { kind: "rollback"; model: string }
  | { kind: "retrain"; model: string };

function GateView({ gate }: { gate: Gate | null }) {
  if (!gate) return <span className="text-xs text-slate-500">no gate result</span>;
  return (
    <div className="space-y-1">
      <Badge tone={gate.passed ? "ok" : "warn"}>{gate.passed ? "✓ gate passed" : "✗ gate failed"} · primary metric {gate.primary_metric.replace(/_/g, " ")}</Badge>
      <ul className="space-y-0.5 text-xs">
        {gate.checks.map((c, i) => (
          <li key={i} className="flex items-start gap-1.5">
            {c.passed ? <Check size={13} className="mt-0.5 shrink-0 text-emerald-300" aria-label="passed" /> : <X size={13} className="mt-0.5 shrink-0 text-rose-300" aria-label="failed" />}
            <span className={c.passed ? "text-slate-300" : "text-rose-200"}>{c.check} <span className="text-slate-500">({c.detail})</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LifecycleTab() {
  const { can, user } = useAuth();
  const admin = can("admin:models");
  const models = useFetch<{ models: ModelInfo[] }>("/models", undefined, { intervalMs: 20000 });
  const jobs = useFetch<{ jobs: RetrainJob[] }>(admin ? "/models/jobs" : null, undefined, { intervalMs: 5000 });
  const [pending, setPending] = useState<Pending | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const running = jobs.data?.jobs.find((j) => j.status === "running" || j.status === "queued");
  const jobFor = useMemo(() => {
    const m = new Map<string, RetrainJob>();
    for (const j of jobs.data?.jobs ?? []) if (j.candidate_version && !m.has(`${j.model_name}:${j.candidate_version}`)) m.set(`${j.model_name}:${j.candidate_version}`, j);
    return m;
  }, [jobs.data]);

  const done = (msg: string) => { setPending(null); setNotice(msg); models.reload(); jobs.reload(); };

  return (
    <div className="space-y-4">
      {admin ? (
        <Note tone="info"><b>Controlled lifecycle.</b> Retraining never replaces the active model: it produces a <i>candidate</i> that is checked against a promotion gate (the primary metric must stay within a tolerance of the active model, plus absolute floors). An administrator promotes it explicitly; a candidate that failed the gate can only be promoted with an explicit, audited override. Every action here is written to the audit log.</Note>
      ) : (
        <div role="status" className="flex items-start gap-3 rounded-lg border border-ink-600 bg-ink-900/60 p-3 text-sm text-slate-300">
          <Lock size={16} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
          <div>
            <div className="font-medium text-slate-100">Read-only view</div>
            Your role (<b className="capitalize">{user?.role ?? "–"}</b>) can see the version history of every model, but <b>promote, roll back and retrain</b> require the administrator role (<code className="font-mono text-xs">admin:models</code>). Retraining jobs and their promotion-gate results are visible to administrators only.
          </div>
        </div>
      )}
      {notice && <div role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">{notice}</div>}

      <FetchView state={models} what="the model registry">
        {(d) => d.models.length === 0 ? <Empty>No models are registered.</Empty> : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {d.models.map((m) => {
              const active = m.versions.find((v) => v.active);
              const sorted = [...m.versions].sort((a, b) => b.created_at.localeCompare(a.created_at));
              return (
                <Card
                  key={m.name}
                  title={<span className="font-mono">{m.name}</span>}
                  subtitle={<>active <span className="font-mono text-slate-300">{m.active_version ?? "–"}</span> · {m.family?.replace(/_/g, " ")} · {m.kind}</>}
                  actions={admin ? (
                    <>
                      <Button size="sm" variant="secondary" disabled={m.versions.length < 2} onClick={() => setPending({ kind: "rollback", model: m.name })} title={m.versions.length < 2 ? "Only one version exists" : "Re-activate the previously active version"}><Undo2 size={13} /> Roll back</Button>
                      <Button size="sm" variant="secondary" disabled={!!running} onClick={() => setPending({ kind: "retrain", model: m.name })} title={running ? `A retraining job is running (${running.model_name})` : "Train a new candidate"}><RefreshCw size={13} /> Retrain</Button>
                    </>
                  ) : null}
                >
                  <h3 className="mb-2 flex items-center gap-1.5 text-xs uppercase tracking-wider text-slate-400"><History size={13} aria-hidden="true" /> Version history (newest first)</h3>
                  <ol className="space-y-3">
                    {sorted.map((v) => {
                      const r = versionRole(v, active);
                      const job = jobFor.get(`${m.name}:${v.version}`);
                      return (
                        <li key={v.version} className="rounded-lg border border-ink-700 bg-ink-900/50 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="break-all font-mono text-xs text-slate-100">{v.version}</div>
                              <div className="mt-0.5 text-[11px] text-slate-500">created {fmtTime(v.created_at, true)} · {v.kind} · sha256 {v.artifact_sha256}…</div>
                            </div>
                            <div className="flex items-center gap-2">
                              <Badge tone={r.tone}>{r.label}</Badge>
                              {admin && !v.active && (
                                <Button size="sm" variant={job?.status === "gate_failed" ? "secondary" : "primary"} onClick={() => setPending({ kind: "promote", model: m.name, version: v.version })} aria-label={`Promote ${v.version}`}><Rocket size={13} /> Promote…</Button>
                              )}
                            </div>
                          </div>
                          <div className="mt-2"><Metrics m={v.headline} /></div>
                          {job && <div className="mt-2 border-t border-ink-700 pt-2"><div className="mb-1 text-[11px] text-slate-500">Retraining job #{job.id} · {statusBadge(job.status)}</div><GateView gate={job.gate} /></div>}
                        </li>
                      );
                    })}
                  </ol>
                </Card>
              );
            })}
          </div>
        )}
      </FetchView>

      {admin && (
        <Card title="Retraining jobs" subtitle="Latest 30 · refreshes every 5 s" pad={false}>
          <FetchView state={jobs} what="retraining jobs">
            {(j) => j.jobs.length === 0 ? <div className="p-4"><Empty>No retraining jobs yet. Start one from a model card above; it creates a candidate and never activates it.</Empty></div> : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead><tr className="border-b border-ink-700 text-xs uppercase tracking-wider text-slate-400">{["Job", "Model", "Status", "Started", "Finished", "Candidate", "Promotion gate"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}</tr></thead>
                  <tbody className="divide-y divide-ink-700/60">
                    {j.jobs.map((x) => (
                      <tr key={x.id} className="align-top">
                        <td className="px-3 py-2 tabular-nums text-slate-400">#{x.id}</td>
                        <td className="px-3 py-2 font-mono text-xs">{x.model_name}</td>
                        <td className="px-3 py-2">{statusBadge(x.status)}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-300">{fmtTime(x.started_at, true)}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-300">{fmtTime(x.finished_at, true)}</td>
                        <td className="px-3 py-2 font-mono text-xs">{x.candidate_version ?? "–"}</td>
                        <td className="min-w-64 px-3 py-2">
                          <GateView gate={x.gate} />
                          {x.log_tail && <details className="mt-1"><summary className="cursor-pointer text-xs text-slate-400">training log (tail)</summary><pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-ink-950 p-2 text-[11px] text-slate-400">{x.log_tail}</pre></details>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </FetchView>
        </Card>
      )}

      {pending?.kind === "promote" && <PromoteDialog model={pending.model} version={pending.version} job={jobFor.get(`${pending.model}:${pending.version}`)} onClose={() => setPending(null)} onDone={done} />}
      {pending?.kind === "rollback" && <RollbackDialog model={pending.model} onClose={() => setPending(null)} onDone={done} />}
      {pending?.kind === "retrain" && <RetrainDialog model={pending.model} onClose={() => setPending(null)} onDone={done} />}
    </div>
  );
}

function PromoteDialog({ model, version, job, onClose, onDone }: { model: string; version: string; job?: RetrainJob; onClose: () => void; onDone: (m: string) => void }) {
  const [reason, setReason] = useState("manual promotion");
  const [override, setOverride] = useState(false);
  const [blockedMsg, setBlockedMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const gateFailed = job?.status === "gate_failed" || blockedMsg !== null;
  const reasonOk = reason.trim().length >= (gateFailed ? 10 : 1);
  const canGo = !busy && reasonOk && (!gateFailed || override);

  const go = async () => {
    setBusy(true);
    setErr(null);
    try {
      await post(`/models/${model}/promote`, { version, reason: reason.trim(), override_gate: gateFailed && override });
      onDone(`${version} is now the active version of ${model}${gateFailed ? " (promotion gate overridden; recorded in the audit log)" : ""}. The inference service has reloaded it.`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setBlockedMsg(e.message);
      else setErr(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      wide
      title={gateFailed ? "Promote a candidate that failed the gate?" : `Promote ${model} version?`}
      footer={<><CancelButton onClick={onClose} /><Button variant={gateFailed ? "danger" : "primary"} disabled={!canGo} onClick={go}>{busy ? "Promoting…" : gateFailed ? "Override gate and promote" : "Promote"}</Button></>}
    >
      <p>Make <span className="break-all font-mono text-slate-100">{version}</span> the <b>active</b> version of <span className="font-mono">{model}</span>. The inference service reloads it immediately and live scores will change. You can roll back afterwards.</p>

      {job ? (
        <div className="rounded-lg border border-ink-700 bg-ink-900/60 p-3">
          <div className="mb-1 text-xs uppercase tracking-wider text-slate-400">Promotion gate result (retraining job #{job.id})</div>
          <GateView gate={job.gate} />
        </div>
      ) : (
        <p className="text-xs text-slate-400">No retraining job is recorded for this version, so there is no gate result to show. The server still enforces the gate if one failed.</p>
      )}

      {gateFailed && (
        <div role="alert" className="space-y-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-amber-100">
          <div className="flex items-start gap-2"><AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <div className="font-medium">{blockedMsg ? "The server refused this promotion (HTTP 409): the candidate failed the promotion gate." : "This candidate failed the promotion gate; a normal promotion would be refused (HTTP 409)."}</div>
              <p className="text-xs">{blockedMsg ? <>Server message: “{blockedMsg}” </> : null}The gate exists to stop a model that is measurably worse (or below an absolute quality floor) from going live. Overriding is allowed, but it is an explicit decision: it needs a documented reason and is recorded in the audit log together with the failed gate.{blockedMsg && " The refusal itself has already been audited."}</p>
            </div>
          </div>
          <label className="flex cursor-pointer items-start gap-2 text-sm">
            <input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} className="mt-0.5 h-4 w-4 accent-rose-500" />
            <span>I understand this candidate failed the gate and I want to override it (<code className="font-mono text-xs">override_gate = true</code>).</span>
          </label>
        </div>
      )}

      <Field label={gateFailed ? "Reason (required for an override, at least 10 characters)" : "Reason (recorded in the audit log)"}>
        <input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
      </Field>
      {err ? <ErrorBox error={err} /> : null}
    </Dialog>
  );
}

function RollbackDialog({ model, onClose, onDone }: { model: string; onClose: () => void; onDone: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const go = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await post<{ ok: boolean; active: string }>(`/models/${model}/rollback`);
      onDone(`Rolled back ${model}: active version is now ${r.active}.`);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} title={`Roll back ${model}?`} footer={<><CancelButton onClick={onClose} /><Button variant="danger" onClick={go} disabled={busy}>{busy ? "Rolling back…" : "Roll back"}</Button></>}>
      <p>The registry re-activates the version that was active before the current one. The inference service reloads immediately, so live scores from <span className="font-mono">{model}</span> change. The action is audited.</p>
      {err ? <ErrorBox error={err} /> : null}
    </Dialog>
  );
}

function RetrainDialog({ model, onClose, onDone }: { model: string; onClose: () => void; onDone: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const go = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await post<{ job_id: number; note: string }>(`/models/${model}/retrain`);
      onDone(`Retraining job #${r.job_id} started for ${model}. ${r.note}`);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} title={`Retrain ${model}?`} footer={<><CancelButton onClick={onClose} /><Button onClick={go} disabled={busy}>{busy ? "Starting…" : "Start retraining"}</Button></>}>
      <p>Starts a training run on the server using the latest ingested datasets (a background process; it can take from seconds to minutes). Only one job can run at a time.</p>
      <Note tone="info">The result is only a <b>candidate</b>. It is evaluated against the promotion gate and shown in the jobs list; the active model is not replaced until an administrator promotes it. The request is audited.</Note>
      {err ? <ErrorBox error={err} /> : null}
    </Dialog>
  );
}
