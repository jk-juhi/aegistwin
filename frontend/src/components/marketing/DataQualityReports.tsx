"use client";
import { useEffect, useState } from "react";
import { Markdown } from "@/components/Markdown";
import { ErrorBox, Spinner } from "@/components/ui";
import { get } from "@/lib/api";

function Report({ name, title }: { name: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [md, setMd] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!open || md !== null) return;
    const ac = new AbortController();
    get<{ markdown: string }>(`/public/data-quality/${name}`, undefined, ac.signal)
      .then((r) => { setMd(r.markdown); setError(null); })
      .catch((e: unknown) => { if (!ac.signal.aborted) setError(e instanceof Error ? e : new Error(String(e))); });
    return () => ac.abort();
  }, [open, md, name, tick]);
  return (
    <details className="rounded-xl border border-ink-700/70 bg-ink-850/60" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer select-none px-4 py-3 text-sm font-medium text-slate-100">{title}</summary>
      <div className="border-t border-ink-700/60 px-4 py-3">
        {error ? <ErrorBox error={error} retry={() => setTick((t) => t + 1)} /> : md === null ? <Spinner label="Loading report…" /> : <div className="max-h-[32rem] overflow-auto"><Markdown>{md}</Markdown></div>}
      </div>
    </details>
  );
}

/** Full data-quality reports (validation checks, outliers, class balance), fetched on demand from /api/public/data-quality/{name}. */
export function DataQualityReports() {
  return (
    <div className="space-y-2">
      <Report name="ai4i2020" title="Quality report: AI4I 2020" />
      <Report name="cmapss_fd001" title="Quality report: NASA C-MAPSS FD001" />
      <Report name="kddcup99" title="Quality report: KDD Cup 1999" />
    </div>
  );
}
