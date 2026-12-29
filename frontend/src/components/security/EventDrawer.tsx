"use client";
import { CheckCircle2, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { AssetLink } from "@/components/asset";
import { Badge, Button, ErrorBox, SeverityBadge, Spinner } from "@/components/ui";
import { post } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtTime, timeAgo } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import { Drawer } from "./Drawer";
import { TechniqueChip, SourceBadge, detectorInfo, humanize, isForbidden, originInfo } from "./shared";
import type { RuleDef, SecEventDetail } from "./types";

function fmtVal(v: unknown): string {
  if (v === null || v === undefined) return "–";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(Math.round(v * 10000) / 10000);
  if (typeof v === "boolean") return v ? "yes" : "no";
  return String(v);
}

/** Generic key/value renderer for the free-form `attrs` object. */
function KV({ data, skip = [] }: { data: Record<string, unknown>; skip?: string[] }) {
  const rows = Object.entries(data).filter(([k]) => !skip.includes(k));
  if (!rows.length) return <p className="text-xs text-slate-500">–</p>;
  return (
    <dl className="divide-y divide-ink-700/50 rounded-lg border border-ink-700/60 bg-ink-850/60 text-xs">
      {rows.map(([k, v]) => (
        <div key={k} className="grid grid-cols-[38%_1fr] gap-2 px-2.5 py-1.5">
          <dt className="text-slate-400">{humanize(k)}</dt>
          <dd className="min-w-0 break-words font-mono text-slate-200">
            {Array.isArray(v) ? (
              v.every((x) => typeof x !== "object" || x === null) ? (
                v.map(fmtVal).join(", ") || "–"
              ) : (
                <div className="space-y-1">
                  {v.map((x, i) => (typeof x === "object" && x ? <KV key={i} data={x as Record<string, unknown>} /> : <span key={i}>{fmtVal(x)}</span>))}
                </div>
              )
            ) : typeof v === "object" && v ? (
              <KV data={v as Record<string, unknown>} />
            ) : (
              fmtVal(v)
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Section({ title, children, hint }: { title: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">{title}</h3>
      {children}
      {hint && <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{hint}</p>}
    </section>
  );
}

function Probabilities({ probs, top }: { probs: Record<string, number>; top?: string }) {
  const rows = Object.entries(probs).sort((a, b) => b[1] - a[1]);
  return (
    <ul className="space-y-1">
      {rows.map(([k, v]) => (
        <li key={k} className="grid grid-cols-[4.5rem_1fr_3rem] items-center gap-2 text-xs">
          <span className={k === top ? "font-semibold uppercase text-slate-100" : "uppercase text-slate-400"}>{k}</span>
          <span className="h-1.5 overflow-hidden rounded-full bg-ink-700">
            <span className="block h-full rounded-full bg-violet-400" style={{ width: `${Math.max(1, v * 100)}%` }} />
          </span>
          <span className="text-right tabular-nums text-slate-300">{v < 0.001 ? "<0.1%" : `${(v * 100).toFixed(1)}%`}</span>
        </li>
      ))}
    </ul>
  );
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

function EventBody({ ev, rules, onOpenEvent, onOpenRule, onChanged }: { ev: SecEventDetail; rules: RuleDef[]; onOpenEvent: (id: string) => void; onOpenRule: (id: string) => void; onChanged: () => void }) {
  const { can } = useAuth();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);
  const [acked, setAcked] = useState<boolean | null>(null);
  const isAcked = acked ?? !!ev.acknowledged;
  const det = detectorInfo(ev.detector);
  const origin = originInfo(ev.origin);
  const rule = det.ruleId ? rules.find((r) => r.id === det.ruleId) : undefined;
  const a = ev.attrs ?? {};
  const classifier = isObj(a.classifier) ? a.classifier : null;
  const evidence = isObj(a.evidence) ? a.evidence : null;
  const description = typeof a.description === "string" ? a.description : null;
  const triggerId = typeof a.trigger_event_id === "string" ? a.trigger_event_id : null;
  const probs = classifier && isObj(classifier.probabilities) ? (classifier.probabilities as Record<string, number>) : null;
  const features = isObj(a.features) ? a.features : null;
  const contributors = Array.isArray(a.model_contributors) ? (a.model_contributors as Obj[]) : [];
  const keyFeatures = isObj(a.key_features) ? a.key_features : null;
  const consumed = ["classifier", "evidence", "description", "trigger_event_id", "features", "model_contributors", "model_score", "key_features", "dataset_label_for_evaluation", "dataset_attack_type"];
  const rest = Object.fromEntries(Object.entries(a).filter(([k]) => !consumed.includes(k)));

  const ack = async () => {
    setBusy(true);
    setErr(null);
    try {
      await post(`/security/events/${ev.id}/acknowledge`);
      setAcked(true);
      onChanged();
    } catch (e) {
      setErr(e instanceof Error ? e : new Error(String(e)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <SeverityBadge severity={ev.severity} />
        <SourceBadge source={ev.source} />
        <Badge tone={origin.tone}>{origin.label}</Badge>
        {isAcked && (
          <Badge tone="ok">
            <CheckCircle2 size={12} aria-hidden="true" /> Acknowledged
          </Badge>
        )}
      </div>
      <dl className="mt-3 grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1.5 text-xs">
        <dt className="text-slate-400">Time</dt>
        <dd className="text-slate-200">
          {fmtTime(ev.ts, true)} <span className="text-slate-500">({timeAgo(ev.ts)})</span>
        </dd>
        <dt className="text-slate-400">Asset</dt>
        <dd className="text-slate-200">
          <AssetLink id={ev.asset_id} />
        </dd>
        <dt className="text-slate-400">Event type</dt>
        <dd className="font-mono text-slate-200">{ev.event_type}</dd>
        <dt className="text-slate-400">Confidence</dt>
        <dd className="text-slate-200">
          <span className="tabular-nums">{Math.round(ev.confidence * 100)}%</span> <span className="text-slate-500">– the detector&apos;s own score, not a probability that an attack occurred</span>
        </dd>
        <dt className="text-slate-400">Detector</dt>
        <dd className="text-slate-200">
          {det.label}
          <span className="block break-all font-mono text-[11px] text-slate-500">{ev.detector}</span>
        </dd>
        {det.ruleId ? (
          <>
            <dt className="text-slate-400">Rule id</dt>
            <dd className="text-slate-200">
              <button onClick={() => onOpenRule(det.ruleId!)} className="font-mono text-brand-300 underline">
                {det.ruleId}
              </button>
              {rule && <span className="ml-1.5 text-slate-400">{rule.title}</span>}
            </dd>
          </>
        ) : (
          ev.classification && (
            <>
              <dt className="text-slate-400">Classification</dt>
              <dd className="font-mono uppercase text-slate-200">{ev.classification}</dd>
            </>
          )
        )}
      </dl>
      {det.note && <p className="mt-2 rounded-lg bg-ink-850 p-2 text-xs leading-relaxed text-slate-400">{det.note}</p>}

      <Section title="MITRE ATT&CK technique labels" hint="Labels describe which technique the signal is consistent with. They do not establish that the technique was used.">
        {ev.mitre?.length ? (
          <ul className="space-y-1.5">
            {ev.mitre.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-2 text-xs">
                <TechniqueChip t={t} />
                <span className="text-slate-200">{t.name}</span>
                <span className="text-slate-500">
                  {t.tactic} · {t.matrix === "ics" ? "ICS" : "Enterprise"}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-slate-500">No technique label on this event.</p>
        )}
      </Section>

      <Section title="Origin">
        <p className="text-xs leading-relaxed text-slate-300">{origin.text}</p>
        <p className="mt-1 break-all font-mono text-[11px] text-slate-500">{ev.origin}</p>
        {ev.scenario_id && (
          <p className="mt-1 text-xs text-slate-400">
            Produced during Simulation Lab run{" "}
            <Link href={`/app/simulation-lab/runs/${encodeURIComponent(ev.scenario_id)}`} className="font-mono text-brand-300 underline">
              {ev.scenario_id}
            </Link>
          </p>
        )}
      </Section>

      {description && (
        <Section title="What the rule looks for">
          <p className="text-xs leading-relaxed text-slate-300">{description}</p>
        </Section>
      )}
      {evidence && (
        <Section title="Evidence">
          <KV data={evidence} />
        </Section>
      )}
      {triggerId && (
        <p className="mt-2 text-xs text-slate-400">
          Raised by event{" "}
          <button onClick={() => onOpenEvent(triggerId)} className="font-mono text-brand-300 underline">
            {triggerId.slice(0, 8)}…
          </button>
        </p>
      )}

      {classifier && probs && (
        <Section
          title="Classifier output"
          hint={<>Novelty detector flag: {fmtVal(classifier.novelty_flag)} (score {fmtVal(classifier.novelty_score)}).</>}
        >
          <Probabilities probs={probs} top={typeof classifier.category === "string" ? classifier.category : undefined} />
        </Section>
      )}
      {keyFeatures && (
        <Section title="Key connection features">
          <KV data={keyFeatures} />
        </Section>
      )}
      {"dataset_label_for_evaluation" in a && (
        <Section title="Dataset ground truth" hint="Stored with the replayed record for model evaluation only; the classifier does not see it.">
          <KV data={{ dataset_label: a.dataset_label_for_evaluation, dataset_attack_type: a.dataset_attack_type }} />
        </Section>
      )}
      {typeof a.model_score === "number" && (
        <Section title="Authentication model" hint="Anomaly score from an Isolation Forest trained on simulated benign logins; higher means more unusual, not more malicious.">
          <KV data={{ model_score: a.model_score }} />
          {contributors.length > 0 && (
            <div className="mt-2">
              <div className="mb-1 text-[11px] text-slate-500">Features that contributed most (robust z-score)</div>
              <KV data={Object.fromEntries(contributors.map((c) => [String(c.feature), `${fmtVal(c.value)}  (z = ${fmtVal(c.robust_z)})`]))} />
            </div>
          )}
        </Section>
      )}
      {features && (
        <Section title="Derived features">
          <KV data={features} />
        </Section>
      )}
      {Object.keys(rest).length > 0 && (
        <Section title="Attributes">
          <KV data={rest} />
        </Section>
      )}

      <Section title="Linked incident">
        {ev.incident_id ? (
          <Link href={`/app/incidents/${ev.incident_id}`} className="inline-flex items-center gap-1.5 text-sm text-brand-300 underline">
            {ev.incident_id} <ExternalLink size={12} aria-hidden="true" />
          </Link>
        ) : (
          <p className="text-xs text-slate-500">Not linked to an incident (yet). Correlation may link it later.</p>
        )}
      </Section>

      {can("write:incidents") && (
        <div className="sticky bottom-0 -mx-4 -mb-4 mt-6 border-t border-ink-700 bg-ink-900 px-4 py-3">
          <Button variant="secondary" onClick={ack} disabled={busy || isAcked}>
            <CheckCircle2 size={15} aria-hidden="true" /> {isAcked ? "Acknowledged" : busy ? "Acknowledging…" : "Acknowledge event"}
          </Button>
          <p className="mt-1.5 text-xs text-slate-500">Marks the event as reviewed in the audit log. It does not change any simulated asset.</p>
          {err && (
            <div className="mt-2">
              <ErrorBox error={err} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function EventDrawer({ eventId, rules, onClose, onOpenEvent, onOpenRule, onChanged }: { eventId: string | null; rules: RuleDef[]; onClose: () => void; onOpenEvent: (id: string) => void; onOpenRule: (id: string) => void; onChanged: () => void }) {
  const { data, error, loading, reload } = useFetch<SecEventDetail>(eventId ? `/security/events/${eventId}` : null);
  const shown = data && data.id === eventId ? data : null;
  return (
    <Drawer open={!!eventId} onClose={onClose} title={shown?.title ?? "Security event"} subtitle={eventId ? <span className="font-mono">{eventId}</span> : undefined}>
      {error && !shown ? <ErrorBox error={isForbidden(error) ? new Error("Your role cannot view security event details.") : error} retry={reload} /> : !shown || loading ? <Spinner label="Loading event…" /> : <EventBody key={shown.id} ev={shown} rules={rules} onOpenEvent={onOpenEvent} onOpenRule={onOpenRule} onChanged={() => { reload(); onChanged(); }} />}
    </Drawer>
  );
}
