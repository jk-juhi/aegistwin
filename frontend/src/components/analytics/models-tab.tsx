"use client";
import { useEffect, useMemo, useState } from "react";
import { Markdown } from "@/components/Markdown";
import { Badge, Button, Card, Empty, ErrorBox, Spinner } from "@/components/ui";
import { cn, fmtNum, fmtTime } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import { FetchView, Forbidden, isForbidden, KV, Note } from "./common";
import type { ModelEvaluation, ModelInfo, ModelVersion, Transparency } from "./types";

export const metricLabel = (k: string) => k.replace(/_/g, " ");
export const fmtMetric = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v > 0.995 && v < 1 ? (v.toFixed(4) === "1.0000" ? v.toFixed(6) : v.toFixed(4)) : v.toFixed(3));

export function versionRole(v: ModelVersion, active: ModelVersion | undefined): { label: string; tone: "ok" | "brand" | "slate" } {
  if (v.active) return { label: "active", tone: "ok" };
  if (active && new Date(v.created_at) > new Date(active.created_at)) return { label: "candidate (newer than active)", tone: "brand" };
  return { label: "previous version", tone: "slate" };
}

export function Metrics({ m }: { m: Record<string, number> | null | undefined }) {
  const e = Object.entries(m ?? {});
  if (!e.length) return <span className="text-slate-500">–</span>;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {e.map(([k, v]) => <li key={k}><Badge tone="slate">{metricLabel(k)} <span className="font-semibold text-slate-100">{fmtMetric(v)}</span></Badge></li>)}
    </ul>
  );
}

export function ModelsTab() {
  const models = useFetch<{ models: ModelInfo[] }>("/models", undefined, { intervalMs: 30000 });
  const tr = useFetch<Transparency>("/public/transparency");
  const [sel, setSel] = useState<string | null>(null);
  return (
    <FetchView state={models} what="the model registry">
      {(d) => {
        const m = d.models.find((x) => x.name === sel) ?? d.models[0];
        return (
          <>
            <Note tone="sim">
              Every model here is trained on <b>public benchmark datasets or on simulated data</b> (AI4I 2020, NASA C-MAPSS FD001, KDD Cup 99, AEGISTWIN&apos;s own simulator). Metrics are held-out results on those datasets and say little about real plants; each model lists its stated limitations. “Baseline” means a development baseline trained on simulated data.
            </Note>
            {d.models.length === 0 ? (
              <Empty>No models are registered.</Empty>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
                <nav aria-label="Registered models" className="space-y-2">
                  {d.models.map((x) => {
                    const on = x.name === m.name;
                    return (
                      <button key={x.name} onClick={() => setSel(x.name)} aria-current={on ? "true" : undefined} className={cn("w-full rounded-xl border p-3 text-left transition", on ? "border-brand-400/50 bg-brand-500/10" : "border-ink-700/70 bg-ink-850/80 hover:bg-ink-800")}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-sm text-slate-100">{x.name}</span>
                          <Badge tone={x.kind === "trained" ? "ok" : "warn"}>{x.kind ?? "–"}</Badge>
                        </div>
                        <div className="mt-1 text-xs text-slate-400">{x.task?.replace(/_/g, " ")} · {x.family?.replace(/_/g, " ")}</div>
                        <div className="mt-0.5 text-xs text-slate-500">dataset {x.dataset ?? "–"} · {x.versions.length} version{x.versions.length === 1 ? "" : "s"}</div>
                      </button>
                    );
                  })}
                </nav>
                <ModelDetail key={m.name} model={m} limitations={tr.data?.models.find((t) => t.name === m.name)?.limitations ?? null} />
              </div>
            )}
          </>
        );
      }}
    </FetchView>
  );
}

function ModelDetail({ model, limitations }: { model: ModelInfo; limitations: string | null }) {
  const sorted = useMemo(() => [...model.versions].sort((a, b) => b.created_at.localeCompare(a.created_at)), [model.versions]);
  const active = model.versions.find((v) => v.active);
  const [version, setVersion] = useState<string | undefined>(model.active_version ?? undefined);
  useEffect(() => { setVersion((v) => (v && model.versions.some((x) => x.version === v) ? v : model.active_version ?? undefined)); }, [model.versions, model.active_version]);
  const ev = useFetch<ModelEvaluation>(version ? `/models/${model.name}/evaluation` : null, { version });
  const cols = useMemo(() => Array.from(new Set(sorted.flatMap((v) => Object.keys(v.headline ?? {})))), [sorted]);
  const mf = ev.data?.manifest as { features?: string[]; dataset_version?: string; seed?: number; artifact_sha256?: string; artifact_bytes?: number } | undefined;

  return (
    <div className="min-w-0 space-y-4">
      <Card
        title={<span className="font-mono">{model.name}</span>}
        subtitle={<>{model.task?.replace(/_/g, " ")} · {model.family?.replace(/_/g, " ")} · dataset <b className="text-slate-200">{model.dataset ?? "–"}</b></>}
        actions={<Badge tone={model.kind === "trained" ? "ok" : "warn"}>{model.kind}</Badge>}
      >
        <div className="space-y-3">
          <div>
            <div className="mb-1 text-xs uppercase tracking-wider text-slate-400">Headline metrics of the active version <span className="font-mono normal-case text-slate-500">{model.active_version}</span></div>
            <Metrics m={model.headline} />
          </div>
          {model.note && <p className="text-xs text-slate-400">Note from the registry: {model.note}</p>}
          {limitations ? <Note tone="warn"><b>Stated limitations:</b> {limitations}</Note> : <p className="text-xs text-slate-500">No limitations text was returned for this model.</p>}
        </div>
      </Card>

      <Card title="Versions" subtitle="Active vs. candidate and previous versions in the registry. Select a version to read its evaluation report." pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-ink-700 text-xs uppercase tracking-wider text-slate-400">
                <th className="px-2 py-2 font-medium">Version</th><th className="px-2 py-2 font-medium">Status</th><th className="px-2 py-2 font-medium">Created</th>
                {cols.map((c) => <th key={c} className="whitespace-nowrap px-2 py-2 font-medium">{metricLabel(c)}</th>)}
                <th className="px-2 py-2 font-medium">Report</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-700/60">
              {sorted.map((v) => {
                const r = versionRole(v, active);
                return (
                  <tr key={v.version} className={cn(version === v.version && "bg-brand-500/5")}>
                    <td className="px-2 py-2 font-mono text-[11px]">{v.version}<div className="text-[10px] text-slate-500">sha256 {v.artifact_sha256}…</div></td>
                    <td className="px-2 py-2"><Badge tone={r.tone}>{r.label}</Badge></td>
                    <td className="px-2 py-2 text-xs text-slate-300">{fmtTime(v.created_at, true)}</td>
                    {cols.map((c) => <td key={c} className="px-2 py-2 tabular-nums">{v.headline?.[c] !== undefined ? fmtMetric(v.headline[c]) : "–"}</td>)}
                    <td className="px-2 py-2"><Button size="sm" variant={version === v.version ? "primary" : "secondary"} aria-pressed={version === v.version} onClick={() => setVersion(v.version)}>{version === v.version ? "Showing" : "View"}</Button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Evaluation report" subtitle={version ? <>Version <span className="font-mono">{version}</span>, rendered from the report the training run wrote (GET /api/models/{model.name}/evaluation)</> : undefined}>
        {!version ? <Empty>No active version.</Empty> : ev.error && !ev.data ? (
          isForbidden(ev.error) ? <Forbidden what="evaluation reports" error={ev.error} /> : <ErrorBox error={ev.error} retry={ev.reload} />
        ) : !ev.data ? <Spinner /> : (
          <div className="space-y-4">
            <div className="overflow-x-auto"><Markdown>{ev.data.report_markdown}</Markdown></div>
            <details className="rounded-lg border border-ink-700 bg-ink-900/50 p-3">
              <summary className="cursor-pointer text-sm text-slate-300">Manifest and provenance</summary>
              <div className="mt-3 space-y-3">
                <KV items={[
                  { k: "Dataset version", v: <span className="font-mono text-xs">{mf?.dataset_version ?? "–"}</span> },
                  { k: "Seed", v: mf?.seed ?? "–" },
                  { k: "Artifact size", v: mf?.artifact_bytes ? `${fmtNum(mf.artifact_bytes / 1024, 0)} KiB` : "–" },
                  { k: "Artifact SHA-256", v: <span className="break-all font-mono text-[11px]">{mf?.artifact_sha256 ?? "–"}</span> },
                ]} />
                {mf?.features && <div><div className="mb-1 text-xs uppercase tracking-wider text-slate-400">Input features ({mf.features.length})</div><div className="flex flex-wrap gap-1">{mf.features.map((f) => <Badge key={f} tone="slate">{f}</Badge>)}</div></div>}
              </div>
            </details>
          </div>
        )}
      </Card>
    </div>
  );
}
