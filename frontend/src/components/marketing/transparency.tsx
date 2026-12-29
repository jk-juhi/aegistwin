"use client";
// Everything here is rendered from GET /api/public/transparency and /api/public/status. No metric value is typed in by hand.
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge, Empty, ErrorBox, Spinner } from "@/components/ui";
import { cn } from "@/lib/format";
import { useFetch, type FetchState } from "@/lib/hooks";

export interface ModelCardData {
  name: string; version: string; kind: string; family: string | null; task: string | null; dataset: string | null;
  headline: Record<string, number> | null; limitations: string | null; note: string | null;
}
export interface DatasetInfo { name: string; use: string; licence: string; url: string | null; nature: string }
export interface Transparency { models: ModelCardData[]; datasets: DatasetInfo[]; disclosure: string }
export interface PublicStatus { engine_running: boolean; models_loaded: number; simulated: boolean }

export const useTransparency = () => useFetch<Transparency>("/public/transparency");

// Display labels only (descriptions of what a model is). Unknown names fall back to the raw identifier.
const MODEL_LABEL: Record<string, string> = {
  pdm_failure_risk: "Failure risk (predictive maintenance)",
  anomaly_detector: "Sensor anomaly detector",
  rul_estimator: "Remaining useful life",
  cyber_event_classifier: "Network event classifier",
  auth_anomaly_detector: "Authentication anomaly detector",
};
const FAMILY_LABEL: Record<string, string> = { gradient_boosting: "Gradient boosting", xgboost: "XGBoost", one_class_svm: "One-class SVM", isolation_forest: "Isolation Forest", random_forest: "Random forest" };
const DATASET_LABEL: Record<string, string> = { ai4i2020: "AI4I 2020 (synthetic)", kddcup99: "KDD Cup 1999", cmapss_fd001: "NASA C-MAPSS FD001 (simulated)" };
const METRIC_LABEL: Record<string, string> = {
  precision: "Precision", recall: "Recall", f1: "F1", roc_auc: "ROC AUC", pr_auc: "PR AUC", accuracy: "Accuracy", macro_f1: "Macro F1", attack_roc_auc: "Attack ROC AUC",
  rmse: "RMSE (cycles)", mae: "MAE (cycles)", nasa_score: "NASA score", interval_coverage: "Interval coverage",
};
const LOWER_BETTER = new Set(["rmse", "mae", "nasa_score"]);
const UNIT_RANGE = (k: string) => !LOWER_BETTER.has(k);

export const modelLabel = (n: string) => MODEL_LABEL[n] ?? n.replace(/_/g, " ");
export const familyLabel = (f: string | null) => (f ? (FAMILY_LABEL[f] ?? f.replace(/_/g, " ")) : null);
export const datasetLabel = (d: string | null) => (d ? (DATASET_LABEL[d] ?? d) : null);
// Never round a value below 1 up to "1.000": truncate to 4 decimals instead so a near-perfect score is not shown as perfect.
const fmtMetric = (k: string, v: number) => {
  if (LOWER_BETTER.has(k)) return v.toFixed(1);
  const t = v.toFixed(3);
  return v < 1 && t === "1.000" ? (Math.floor(v * 10000) / 10000).toFixed(4) : t;
};

function MetricRow({ k, v }: { k: string; v: number }) {
  const bar = UNIT_RANGE(k) && v >= 0 && v <= 1;
  return (
    <div className="flex items-center gap-3 text-sm">
      <dt className="w-36 shrink-0 text-slate-400 sm:w-40">{METRIC_LABEL[k] ?? k.replace(/_/g, " ")}</dt>
      <dd className="flex min-w-0 flex-1 items-center gap-2">
        {bar && (
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-700" aria-hidden="true">
            <span className="block h-full rounded-full bg-gradient-to-r from-sky-500 to-sky-300" style={{ width: `${(v * 100).toFixed(1)}%` }} />
          </span>
        )}
        <span title={String(v)} className={cn("tabular-nums font-medium text-slate-100", !bar && "flex-1 text-right")}>{fmtMetric(k, v)}{LOWER_BETTER.has(k) && <span className="ml-1 text-[10px] font-normal text-slate-500">lower is better</span>}</span>
      </dd>
    </div>
  );
}

export function ModelCard({ m, compact = false, extra }: { m: ModelCardData; compact?: boolean; extra?: ReactNode }) {
  const metrics = Object.entries(m.headline ?? {}).filter(([, v]) => typeof v === "number" && Number.isFinite(v));
  const baseline = m.kind === "baseline";
  return (
    <article className="flex flex-col rounded-xl border border-ink-700/70 bg-ink-850/80 p-4" aria-label={modelLabel(m.name)}>
      <header>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="text-base font-semibold text-white">{modelLabel(m.name)}</h3>
          <Badge tone={baseline ? "warn" : "brand"}>{baseline ? "development baseline" : "trained on public data"}</Badge>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          {[familyLabel(m.family), datasetLabel(m.dataset)].filter(Boolean).join(" · ") || "–"}
        </p>
        <p className="mt-0.5 font-mono text-[11px] text-slate-500" title="Active model version in this deployment">{m.name} · {m.version}</p>
      </header>
      {metrics.length > 0 ? (
        <dl className="mt-3 space-y-1.5" aria-label="Measured metrics">
          {metrics.map(([k, v]) => <MetricRow key={k} k={k} v={v} />)}
        </dl>
      ) : (
        <p className="mt-3 text-sm text-slate-500">No metrics reported for this version.</p>
      )}
      {extra}
      <div className="mt-3 border-t border-ink-700/60 pt-3 text-xs leading-relaxed text-slate-400">
        {m.limitations ? (
          compact ? (
            <details className="group">
              <summary className="cursor-pointer select-none font-medium text-amber-300/90 marker:text-amber-300/60">Limitations</summary>
              <p className="mt-1.5">{m.limitations}</p>
            </details>
          ) : (
            <><span className="font-medium text-amber-300/90">Limitations. </span>{m.limitations}</>
          )
        ) : (
          <span className="text-slate-500">No limitations text reported by the API.</span>
        )}
      </div>
    </article>
  );
}

export function ModelGrid({ state, compact = false, className, extra }: { state: FetchState<Transparency>; compact?: boolean; className?: string; extra?: (m: ModelCardData) => ReactNode }) {
  const { data, error, loading, reload } = state;
  if (loading && !data) return <Spinner label="Loading model cards from the API…" />;
  if (error && !data) return <ErrorBox error={new Error(`Could not load the model cards (${error.message}). Nothing is shown rather than made-up numbers.`)} retry={reload} />;
  if (!data || data.models.length === 0) return <Empty>The API reports no active models.</Empty>;
  return <div className={cn("grid gap-4 sm:grid-cols-2 lg:grid-cols-3", className)}>{data.models.map((m) => <ModelCard key={m.name} m={m} compact={compact} extra={extra?.(m)} />)}</div>;
}

export function StatusChip() {
  const { data, error, loading } = useFetch<PublicStatus>("/public/status", undefined, { intervalMs: 15000 });
  if (loading && !data) return <span className="text-xs text-slate-500" role="status">Checking engine…</span>;
  if (!data) return <Badge tone="slate">{error ? "Engine status unavailable" : "–"}</Badge>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Badge tone={data.engine_running ? "ok" : "bad"}>{data.engine_running ? "Simulation engine running" : "Simulation engine not running"}</Badge>
      <Badge tone="brand">{data.models_loaded} models loaded</Badge>
      {data.simulated && <Badge tone="warn">data: simulated</Badge>}
    </span>
  );
}

/** Landing page strip. */
export function LiveNumbers() {
  const state = useTransparency();
  const { data } = state;
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <StatusChip />
        <span className="text-xs text-slate-500">Live from <code className="font-mono">/api/public/status</code> and <code className="font-mono">/api/public/transparency</code></span>
      </div>
      <ModelGrid state={state} compact />
      {data?.disclosure && <p className="mt-4 text-xs leading-relaxed text-slate-500">{data.disclosure}</p>}
      <p className="mt-4">
        <Link href="/technology#models" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-300 hover:text-brand-200">All model cards, datasets and limitations <ArrowRight size={14} aria-hidden="true" /></Link>
      </p>
    </div>
  );
}
