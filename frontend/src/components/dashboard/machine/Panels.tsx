"use client";
import { ArrowRight, Lock } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Badge, Button, Card, Empty, Field, SeverityBadge, Spinner, inputClass } from "@/components/ui";
import { ApiError, patch, post } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn, fmtNum, fmtTime, timeAgo, verdictLabel } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import { AssetRef, KindIcon, QueryError, SecurityLevel } from "../common";
import { ENGINE_RULES, SENSORS, deviation, deviationTone, fmtDev, ratedValue, toneText, type FleetAsset } from "../fleet";
import { ANOMALY_FEATURE, RISK_FEATURE, type AssetDetail, type AssetLinkRow, type MaintRecord } from "./shared";

// ---------------------------------------------------------------------------------------------------- sensor tiles
export function SensorTiles({ a }: { a: FleetAsset }) {
  const running = a.status === "running";
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {SENSORS.map((s) => {
        const v = a.sensors[s.key];
        const rated = ratedValue(s, a.rated, a.ambient);
        const dev = deviation(s, v, a.rated, a.ambient);
        const tone = deviationTone(running ? dev : null);
        return (
          <div key={s.key} className="rounded-xl border border-ink-700/70 bg-ink-850/80 p-3">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wide text-slate-400">
              <span>{s.label}</span>
              {a.live && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 pulse-dot" title="live value" />}
            </div>
            <div className={cn("mt-1 text-xl font-semibold tabular-nums", toneText[tone])}>
              {fmtNum(v, s.digits)} <span className="text-xs font-normal text-slate-500">{s.unit}</span>
            </div>
            <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
              {rated !== null ? (
                <>
                  <span title={s.key === "temperature_c" ? "Rated = ambient temperature + rated temperature rise" : "Rated (design) value of this machine profile"}>rated {fmtNum(rated, s.digits)}</span>
                  <span className={cn("font-medium tabular-nums", toneText[tone])} title="Deviation from the rated value (temperature: relative to the rated rise above ambient)">{running ? fmtDev(dev) : "–"}</span>
                </>
              ) : (
                <span>{s.key === "tool_wear_min" ? "accumulates; reset by maintenance" : s.key === "humidity_pct" ? `ambient ${fmtNum(a.ambient, 1)} °C` : "no rated value"}</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------- explanation
export function ExplanationCard({ a, d }: { a: FleetAsset; d: AssetDetail }) {
  const scoredNow = a.status === "running" && !a.warmingUp;
  const show = a.alarm || (a.anomaly ?? 0) >= ENGINE_RULES.explainFrom;
  const ex = d.anomaly_explanation;
  const risk = d.top_risk_contributors ?? [];
  return (
    <Card
      title={a.alarm ? "Why is this machine flagged? (alarm active)" : "Anomaly explanation"}
      subtitle="Which inputs deviate most from the learned normal behaviour. Evidence is consistent with the pattern below – it is a model output, not a confirmed root cause."
    >
      {!scoredNow ? (
        <Empty>This machine is {a.warmingUp ? "warming up" : `not running (${a.status ?? "unknown"})`}, so it is not scored right now.</Empty>
      ) : !show || !ex ? (
        <p className="text-sm text-slate-400">
          No alarm and the anomaly score ({a.anomaly !== null ? a.anomaly.toFixed(2) : "–"}) is below {ENGINE_RULES.explainFrom}. The explanation is shown when an alarm is active or the score reaches {ENGINE_RULES.explainFrom}.
        </p>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-slate-400">Pattern hint:</span>
            {ex.pattern_hint ? (
              <>
                <Badge tone="warn">{ex.pattern_hint}</Badge>
                <span className="text-xs text-slate-400">similarity {ex.pattern_similarity.toFixed(2)} to a simulated fault signature (cosine) – a heuristic, not a diagnosis</span>
              </>
            ) : (
              <span className="text-slate-300">no signature matches (best similarity {ex.pattern_similarity.toFixed(2)} &lt; 0.5)</span>
            )}
          </div>
          <div>
            <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">Top contributing features</h3>
            {ex.contributing_features.length === 0 ? (
              <p className="text-sm text-slate-400">No single feature deviates by more than 1 robust standard deviation.</p>
            ) : (
              <ul className="space-y-2">
                {ex.contributing_features.map((f) => {
                  const m = ANOMALY_FEATURE[f.feature];
                  return (
                    <li key={f.feature} className="text-sm">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <span className="text-slate-100">{m?.label ?? f.feature}</span>
                        <span className="text-xs text-slate-400">
                          {m ? m.fmt(f.value) : fmtNum(f.value, 2)} · <b className={f.direction === "high" ? "text-amber-300" : "text-sky-300"}>{f.direction}</b> ({f.robust_z >= 0 ? "+" : "−"}{Math.abs(f.robust_z).toFixed(1)} robust z)
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-700" role="meter" aria-label={`Share of explanation: ${(f.share * 100).toFixed(0)} %`} aria-valuenow={Math.round(f.share * 100)} aria-valuemin={0} aria-valuemax={100}>
                        <div className="h-full rounded-full bg-amber-400" style={{ width: `${Math.round(f.share * 100)}%` }} />
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500">share of explanation {(f.share * 100).toFixed(0)} %</div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          {risk.length > 0 && (
            <div>
              <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">Failure-risk drivers (occlusion attribution)</h3>
              <ul className="space-y-1 text-sm">
                {risk.map((c) => (
                  <li key={c.feature} className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="text-slate-100">{RISK_FEATURE[c.feature] ?? c.feature}</span>
                    <span className="text-xs text-slate-400">value {fmtNum(c.value, 1)} · {c.direction} ({c.effect >= 0 ? "+" : "−"}{Math.abs(c.effect * 100).toFixed(1)} pts of risk)</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      {/* failure-risk drivers are useful even without an anomaly */}
      {scoredNow && (!show || !ex) && risk.length > 0 && (
        <div className="mt-4">
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">Failure-risk drivers (occlusion attribution)</h3>
          <ul className="space-y-1 text-sm">
            {risk.map((c) => (
              <li key={c.feature} className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="text-slate-100">{RISK_FEATURE[c.feature] ?? c.feature}</span>
                <span className="text-xs text-slate-400">value {fmtNum(c.value, 1)} · {c.direction} ({c.effect >= 0 ? "+" : "−"}{Math.abs(c.effect * 100).toFixed(1)} pts of risk)</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------------- connections
export function ConnectionsCard({ id, links, names }: { id: string; links: AssetLinkRow[]; names: Map<string, { name: string; kind: string }> }) {
  const out = links.filter((l) => l.source === id);
  const inc = links.filter((l) => l.target === id);
  const rel = (r: string) => r.replace(/_/g, " ");
  const row = (l: AssetLinkRow, other: string, dir: "out" | "in") => {
    const n = names.get(other);
    return (
      <li key={`${l.source}-${l.target}-${l.relation}`} className="flex items-center gap-2 text-sm">
        {dir === "out" ? <ArrowRight size={13} className="shrink-0 text-slate-500" aria-label="outgoing" /> : <ArrowRight size={13} className="shrink-0 rotate-180 text-slate-500" aria-label="incoming" />}
        <span className="w-28 shrink-0 text-xs text-slate-400">{rel(l.relation)}</span>
        {n && <KindIcon kind={n.kind} className="shrink-0 text-slate-500" />}
        <AssetRef id={other} name={n?.name} className="min-w-0 truncate" />
      </li>
    );
  };
  return (
    <Card title="Connected assets" subtitle="Relationships in the simulated plant topology (control, network, supply)">
      {links.length === 0 ? (
        <Empty>No links recorded for this asset.</Empty>
      ) : (
        <div className="space-y-3">
          {out.length > 0 && <div><div className="mb-1 text-[11px] uppercase tracking-wide text-slate-500">This asset → others</div><ul className="space-y-1.5">{out.map((l) => row(l, l.target, "out"))}</ul></div>}
          {inc.length > 0 && <div><div className="mb-1 text-[11px] uppercase tracking-wide text-slate-500">Others → this asset</div><ul className="space-y-1.5">{inc.map((l) => row(l, l.source, "in"))}</ul></div>}
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------------- security + incidents
interface SecEv { id: string; ts: number; severity: string; title: string; source: string; event_type: string; classification: string | null; incident_id: string | null; acknowledged: boolean; origin: string }

export function AssetSecurityCard({ id, level }: { id: string; level: number }) {
  const { can, user } = useAuth();
  const allowed = can("read:security");
  const { data, error, loading, reload } = useFetch<{ total: number; events: SecEv[] }>(allowed ? "/security/events" : null, { asset_id: id, minutes: 60, limit: 12 }, { intervalMs: 15000 });
  return (
    <Card title="Security" subtitle="Security events recorded for this asset (simulated or replayed from public datasets)" actions={<SecurityLevel level={level} />}>
      <p className="mb-3 text-xs text-slate-400">
        The security level (0–1) is an indicator of recent security events on this asset that decays linearly to 0 within 3 minutes; it subtracts up to 30 points from the health index.
      </p>
      {!allowed ? (
        <div className="flex items-start gap-2 rounded-lg border border-ink-600 bg-ink-900/60 p-3 text-sm text-slate-300">
          <Lock size={15} className="mt-0.5 shrink-0 text-slate-400" />
          <span>Security events are visible to the analyst and admin roles. Your role ({user?.role ?? "unknown"}) sees only the security level above.</span>
        </div>
      ) : loading && !data ? (
        <Spinner />
      ) : error && !data ? (
        <QueryError error={error} what="security events" retry={reload} />
      ) : !data || data.events.length === 0 ? (
        <Empty>No security events for this asset in the last 60 minutes.</Empty>
      ) : (
        <>
          <ul className="divide-y divide-ink-700/50">
            {data.events.map((e) => (
              <li key={e.id} className="flex items-start justify-between gap-2 py-2 text-sm">
                <div className="min-w-0">
                  <div className="break-words text-slate-100">{e.title}</div>
                  <div className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] text-slate-400">
                    <span>{e.source}</span>
                    <span title={fmtTime(e.ts, true)}>{timeAgo(e.ts)}</span>
                    {e.incident_id && <Link href={can("read:incidents") ? `/app/incidents/${e.incident_id}` : "/app/incidents"} className="text-brand-300 hover:underline">{e.incident_id}</Link>}
                    {e.acknowledged && <span>acknowledged</span>}
                  </div>
                </div>
                <SeverityBadge severity={e.severity} />
              </li>
            ))}
          </ul>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
            <span>{data.events.length} of {data.total} events in the last 60 min</span>
            <Link href="/app/cybersecurity" className="text-brand-300 hover:underline">Open Cybersecurity</Link>
          </div>
        </>
      )}
    </Card>
  );
}

export function RelatedIncidentsCard({ incidents }: { incidents: AssetDetail["incidents"] }) {
  const { can } = useAuth();
  return (
    <Card title="Related incidents" subtitle="Incidents whose primary asset is this one (the correlation engine reports associations, not proven causes)">
      {incidents.length === 0 ? (
        <Empty>No incidents recorded for this asset.</Empty>
      ) : (
        <ul className="space-y-2">
          {incidents.map((i) => (
            <li key={i.id} className="rounded-lg border border-ink-700/60 bg-ink-900/40 p-2.5 text-sm">
              <div className="flex items-start justify-between gap-2">
                {can("read:incidents") ? (
                  <Link href={`/app/incidents/${i.id}`} className="min-w-0 break-words font-medium text-slate-100 hover:underline">{i.title}</Link>
                ) : (
                  <span className="min-w-0 break-words font-medium text-slate-100">{i.title}</span>
                )}
                <SeverityBadge severity={i.severity} />
              </div>
              <div className="mt-1 flex flex-wrap gap-x-2 text-[11px] text-slate-400">
                <span className="font-mono">{i.id}</span>
                <span>{verdictLabel[i.verdict] ?? i.verdict}</span>
                <span>status {i.status}</span>
                <span>{timeAgo(i.created_at)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------------- maintenance
const STATUS_TONE: Record<string, "ok" | "warn" | "brand" | "slate" | "bad"> = { scheduled: "brand", in_progress: "warn", completed: "ok", cancelled: "slate" };
const toLocalInput = (ms: number) => {
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
};

export function MaintenancePanel({ id, riskBand, onChanged }: { id: string; riskBand: string | null; onChanged?: () => void }) {
  const { can } = useAuth();
  const canWrite = can("write:maintenance");
  const { data, error, loading, reload } = useFetch<{ records: MaintRecord[] }>("/maintenance", { asset_id: id }, { intervalMs: 15000 });
  const [kind, setKind] = useState("inspection");
  const [when, setWhen] = useState("");
  const [notes, setNotes] = useState("");
  const [source, setSource] = useState("manual");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const records = data?.records ?? [];
  const hasOpen = records.some((r) => r.status === "scheduled" || r.status === "in_progress");

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("create");
    setMsg(null);
    try {
      const body: Record<string, unknown> = { asset_id: id, kind, notes: notes.trim(), source };
      if (when) body.scheduled_for = new Date(when).getTime() / 1000;
      await post("/maintenance", body);
      setNotes("");
      setWhen("");
      setSource("manual");
      setMsg({ ok: true, text: "Work order created." });
      reload();
      onChanged?.();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError && err.status === 403 ? "Your role cannot create work orders." : err instanceof Error ? err.message : "Request failed" });
    } finally {
      setBusy(null);
    }
  };

  const setStatus = async (r: MaintRecord, status: string) => {
    setBusy(`${r.id}:${status}`);
    setMsg(null);
    try {
      const res = await patch<{ effect: string | null }>(`/maintenance/${r.id}`, { status });
      setMsg({ ok: true, text: `Work order #${r.id} is now ${status.replace("_", " ")}.${res.effect ? ` ${res.effect[0].toUpperCase()}${res.effect.slice(1)}.` : ""}` });
      reload();
      onChanged?.();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Request failed" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card title="Maintenance work orders" subtitle="Records for this asset. Completing a preventive/corrective order resets the SIMULATED tool wear – nothing physical happens.">
      {riskBand === "high" && !hasOpen && !loading && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-200">
          <span>Failure risk is in the high band and there is no open work order for this machine.</span>
          {canWrite && <Button size="sm" variant="secondary" onClick={() => { setKind("preventive"); setSource("model_recommendation"); setNotes("Created from a high failure-risk indication (model output, simulated data)."); }}>Pre-fill from risk</Button>}
        </div>
      )}
      {loading && !data ? (
        <Spinner />
      ) : error && !data ? (
        <QueryError error={error} what="maintenance records" retry={reload} />
      ) : records.length === 0 ? (
        <Empty>No work orders for this asset.</Empty>
      ) : (
        <ul className="divide-y divide-ink-700/50">
          {records.map((r) => {
            const open = r.status === "scheduled" || r.status === "in_progress";
            return (
              <li key={r.id} className="py-2.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-slate-400">#{r.id}</span>
                    <span className="font-medium capitalize text-slate-100">{r.kind}</span>
                    <Badge tone={STATUS_TONE[r.status] ?? "slate"}>{r.status.replace("_", " ")}</Badge>
                    {r.source !== "manual" && <Badge tone="slate">{r.source.replace("_", " ")}</Badge>}
                  </div>
                  {canWrite && open && (
                    <div className="flex gap-1.5">
                      {r.status === "scheduled" && <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => setStatus(r, "in_progress")}>Start</Button>}
                      <Button size="sm" variant="primary" disabled={busy !== null} onClick={() => setStatus(r, "completed")}>Complete</Button>
                      <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => setStatus(r, "cancelled")}>Cancel</Button>
                    </div>
                  )}
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  scheduled {r.scheduled_for ? fmtTime(r.scheduled_for, true) : "–"}{r.completed_at ? ` · completed ${fmtTime(r.completed_at, true)}` : ""} · created {timeAgo(r.created_at)}
                </div>
                {r.notes && <p className="mt-1 whitespace-pre-wrap break-words text-xs text-slate-300">{r.notes}</p>}
              </li>
            );
          })}
        </ul>
      )}
      {msg && <p role="status" className={cn("mt-3 rounded-lg px-3 py-2 text-xs", msg.ok ? "bg-emerald-500/10 text-emerald-200" : "bg-rose-500/10 text-rose-200")}>{msg.text}</p>}

      {canWrite ? (
        <form onSubmit={create} className="mt-4 space-y-3 border-t border-ink-700/60 pt-4">
          <h3 className="text-sm font-semibold text-slate-100">New work order</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Type">
              <select value={kind} onChange={(e) => setKind(e.target.value)} className={inputClass}>
                <option value="inspection">Inspection</option>
                <option value="preventive">Preventive</option>
                <option value="corrective">Corrective</option>
              </select>
            </Field>
            <Field label="Scheduled for" hint="Empty = in one hour">
              <input type="datetime-local" value={when} min={toLocalInput(Date.now())} onChange={(e) => setWhen(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Reason">
              <select value={source} onChange={(e) => setSource(e.target.value)} className={inputClass}>
                <option value="manual">Manual</option>
                <option value="model_recommendation">Model recommendation</option>
                <option value="incident">Incident follow-up</option>
              </select>
            </Field>
          </div>
          <Field label="Notes" hint={`${notes.length}/2000`}>
            <textarea value={notes} maxLength={2000} rows={2} onChange={(e) => setNotes(e.target.value)} className={inputClass} placeholder="What should be checked or done?" />
          </Field>
          <Button type="submit" disabled={busy !== null}>{busy === "create" ? "Creating…" : "Create work order"}</Button>
        </form>
      ) : (
        <p className="mt-4 flex items-start gap-2 border-t border-ink-700/60 pt-3 text-xs text-slate-400">
          <Lock size={13} className="mt-0.5 shrink-0" /> Creating and updating work orders needs the engineer or admin role. You can view the records.
        </p>
      )}
    </Card>
  );
}

