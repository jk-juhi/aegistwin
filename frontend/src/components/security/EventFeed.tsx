"use client";
import { CheckCircle2, ChevronLeft, ChevronRight, Link2, Pause, Play, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge, Card, Empty, ErrorBox, SeverityBadge, Spinner, inputClass } from "@/components/ui";
import { cn, fmtTime, timeAgo } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import { useLive, type LiveMessage } from "@/lib/live";
import { OriginBadge, SEVERITY_RANK, SOURCES, SOURCE_LABEL, TechniqueChip, detectorInfo, isForbidden } from "./shared";
import type { AssetLite, RuleDef, SecEvent, SecEventsResp } from "./types";

const PAGE = 25;
const KDD_CLASSES = ["normal", "dos", "probe", "r2l", "u2r"];
const OTHER_CLASSES = ["abnormal_authentication", "egress_anomaly"];

/** WebSocket message → SecEvent (or null). */
const asEvent = (m: LiveMessage): SecEvent | null => {
  if (m.type !== "security_event") return null;
  const e = (m as { event?: SecEvent }).event;
  return e && typeof e.id === "string" ? e : null;
};

interface Filters {
  severity: string; // "" = any
  source: string;
  asset: string;
  classification: string;
  text: string;
}

function matches(e: SecEvent, f: Filters, showInfo: boolean, windowMin: number): boolean {
  const rank = SEVERITY_RANK[e.severity] ?? 0;
  const min = f.severity ? SEVERITY_RANK[f.severity] : showInfo ? 0 : 1;
  if (rank < min) return false;
  if (f.source && e.source !== f.source) return false;
  if (f.asset && e.asset_id !== f.asset) return false;
  if (f.classification && e.classification !== f.classification) return false;
  if (f.text) {
    const t = f.text.toLowerCase();
    if (![e.title, e.asset_id, e.detector, e.classification ?? ""].some((x) => x.toLowerCase().includes(t))) return false;
  }
  return e.ts >= Date.now() / 1000 - windowMin * 60;
}

export function EventFeed({ windowMin, showInfo, onShowInfo, assets, rules, selectedId, onOpen, refreshKey, assetRequest }: {
  windowMin: number;
  showInfo: boolean;
  onShowInfo: (v: boolean) => void;
  assets: AssetLite[];
  rules: RuleDef[];
  selectedId: string | null;
  onOpen: (id: string) => void;
  refreshKey: number;
  /** set by the page when an asset is picked in the heat list */
  assetRequest: { id: string; n: number } | null;
}) {
  const { status, subscribe } = useLive();
  const [f, setF] = useState<Filters>({ severity: "", source: "", asset: "", classification: "", text: "" });
  const [textInput, setTextInput] = useState("");
  const [page, setPage] = useState(0);
  const [paused, setPaused] = useState(false);
  const [live, setLive] = useState<SecEvent[]>([]);
  const pausedRef = useRef(paused);
  useEffect(() => {
    pausedRef.current = paused;
  });

  // debounce the free-text filter
  useEffect(() => {
    const t = setTimeout(() => setF((x) => (x.text === textInput.trim() ? x : { ...x, text: textInput.trim() })), 300);
    return () => clearTimeout(t);
  }, [textInput]);

  useEffect(() => {
    if (assetRequest) setF((x) => ({ ...x, asset: assetRequest.id }));
  }, [assetRequest]);

  // reset to the first page whenever a filter changes
  const fkey = `${f.severity}|${f.source}|${f.asset}|${f.classification}|${f.text}|${showInfo}|${windowMin}`;
  useEffect(() => setPage(0), [fkey]);

  // live events straight from the WebSocket
  useEffect(
    () =>
      subscribe((m) => {
        const e = asEvent(m);
        if (!e || pausedRef.current) return;
        setLive((x) => [e, ...x.filter((y) => y.id !== e.id)].slice(0, 200));
      }),
    [subscribe],
  );

  const clientClass = !!f.classification;
  const query = {
    minutes: windowMin,
    severity: f.severity || (showInfo ? undefined : "low"),
    source: f.source,
    asset_id: f.asset,
    q: f.text || f.classification || undefined,
    limit: clientClass ? 500 : PAGE,
    offset: clientClass ? 0 : page * PAGE,
    _k: refreshKey,
  };
  const { data, error, loading, reload } = useFetch<SecEventsResp>("/security/events", query, { intervalMs: paused ? undefined : 8000 });

  const { rows, total } = useMemo(() => {
    if (!data) return { rows: [] as SecEvent[], total: 0 };
    let fetched = data.events;
    let base = data.total;
    if (clientClass) {
      fetched = fetched.filter((e) => e.classification === f.classification);
      base = fetched.length;
    }
    const ids = new Set(fetched.map((e) => e.id));
    const fresh = page === 0 ? live.filter((e) => !ids.has(e.id) && matches(e, f, showInfo, windowMin)) : [];
    const merged = [...fresh, ...fetched].sort((a, b) => b.ts - a.ts);
    const t = base + fresh.length;
    if (clientClass) return { rows: merged.slice(page * PAGE, page * PAGE + PAGE), total: t };
    return { rows: page === 0 ? merged.slice(0, PAGE) : merged, total: t };
  }, [data, live, page, clientClass, f, showInfo, windowMin]);

  const pages = Math.max(1, Math.ceil(total / PAGE));
  const classOptions = [...KDD_CLASSES, ...OTHER_CLASSES, ...rules.map((r) => r.id)];
  const anyFilter = !!(f.severity || f.source || f.asset || f.classification || f.text);
  const clear = () => {
    setF({ severity: "", source: "", asset: "", classification: "", text: "" });
    setTextInput("");
  };
  const sel = cn(inputClass, "w-auto min-w-0 py-1.5 text-xs");

  return (
    <Card
      title="Live event feed"
      subtitle={`Newest first · last ${windowMin >= 60 ? `${windowMin / 60} h` : `${windowMin} min`} · simulated events and KDD99 replay`}
      pad={false}
      actions={
        <>
          <span className={cn("hidden items-center gap-1.5 text-xs sm:inline-flex", status === "open" && !paused ? "text-emerald-300" : "text-slate-400")}>
            <span className={cn("h-2 w-2 rounded-full", status === "open" && !paused ? "bg-emerald-400 pulse-dot" : "bg-slate-500")} />
            {paused ? "Paused" : status === "open" ? "Live" : "Polling only"}
          </span>
          <button
            onClick={() => setPaused((p) => !p)}
            aria-pressed={paused}
            className="inline-flex items-center gap-1.5 rounded-lg border border-ink-600 bg-ink-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-ink-700"
          >
            {paused ? <Play size={12} aria-hidden="true" /> : <Pause size={12} aria-hidden="true" />} {paused ? "Resume" : "Pause"}
          </button>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-700/60 px-4 py-3" role="search" aria-label="Filter events">
        <label className="relative w-full sm:w-auto">
          <span className="sr-only">Search events</span>
          <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
          <input value={textInput} onChange={(e) => setTextInput(e.target.value)} placeholder="Search title, asset, detector…" className={cn(inputClass, "w-full py-1.5 pl-8 text-xs sm:w-56")} />
        </label>
        <label>
          <span className="sr-only">Minimum severity</span>
          <select className={sel} value={f.severity} onChange={(e) => setF({ ...f, severity: e.target.value })}>
            <option value="">Any severity</option>
            <option value="low">Low and above</option>
            <option value="medium">Medium and above</option>
            <option value="high">High and above</option>
            <option value="critical">Critical only</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Source</span>
          <select className={sel} value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}>
            <option value="">Any source</option>
            {SOURCES.map((s) => (
              <option key={s} value={s}>
                {SOURCE_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Asset</span>
          <select className={sel} value={f.asset} onChange={(e) => setF({ ...f, asset: e.target.value })}>
            <option value="">Any asset</option>
            {assets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.id}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Classification</span>
          <select className={sel} value={f.classification} onChange={(e) => setF({ ...f, classification: e.target.value })}>
            <option value="">Any classification</option>
            {classOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="inline-flex items-center gap-1.5 text-xs text-slate-300">
          <input type="checkbox" checked={showInfo} onChange={(e) => onShowInfo(e.target.checked)} className="h-3.5 w-3.5 accent-sky-400" />
          Show info events
        </label>
        {anyFilter && (
          <button onClick={clear} className="text-xs text-brand-300 underline">
            Clear filters
          </button>
        )}
      </div>

      {error ? (
        <div className="p-4">
          <ErrorBox error={isForbidden(error) ? new Error("Your role cannot view security events.") : error} retry={reload} />
        </div>
      ) : !data && loading ? (
        <div className="px-4">
          <Spinner label="Loading events…" />
        </div>
      ) : rows.length === 0 ? (
        <div className="p-4">
          <Empty>
            No events match these filters in this window.
            {!showInfo && !f.severity && " Informational events are hidden."} Try a longer window, or launch a scenario in the Simulation Lab to generate events.
          </Empty>
        </div>
      ) : (
        <>
        <ul className="divide-y divide-ink-700/50 md:hidden" aria-label="Security events">
          {rows.map((e) => (
            <li key={e.id}>
              <button onClick={() => onOpen(e.id)} className={cn("block w-full px-4 py-3 text-left hover:bg-ink-800/60", selectedId === e.id && "bg-ink-800")}>
                <span className="flex items-center justify-between gap-2">
                  <SeverityBadge severity={e.severity} />
                  <span className="text-[11px] tabular-nums text-slate-400">
                    {fmtTime(e.ts)} · {timeAgo(e.ts)}
                  </span>
                </span>
                <span className="mt-1.5 block text-sm text-slate-100">{e.title}</span>
                <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-400">
                  <span className="font-mono text-slate-300">{e.asset_id}</span>
                  <span>{SOURCE_LABEL[e.source] ?? e.source}</span>
                  {e.classification && <span className="font-mono uppercase">{e.classification}</span>}
                  <span className="tabular-nums">{Math.round(e.confidence * 100)}% conf.</span>
                  <OriginBadge origin={e.origin} />
                  {e.incident_id && <span className="inline-flex items-center gap-1 text-violet-300"><Link2 size={12} aria-hidden="true" />{e.incident_id}</span>}
                  {e.acknowledged && <span className="inline-flex items-center gap-1 text-emerald-400"><CheckCircle2 size={12} aria-hidden="true" />acknowledged</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="relative hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-ink-700 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="whitespace-nowrap px-3 py-2 font-medium">Time</th>
                <th className="px-3 py-2 font-medium">Severity</th>
                <th className="hidden px-3 py-2 font-medium md:table-cell">Source</th>
                <th className="px-3 py-2 font-medium">Asset</th>
                <th className="px-3 py-2 font-medium">Event</th>
                <th className="hidden px-3 py-2 font-medium lg:table-cell">Detector</th>
                <th className="hidden px-3 py-2 font-medium xl:table-cell">ATT&amp;CK</th>
                <th className="hidden px-3 py-2 font-medium lg:table-cell">Origin</th>
                <th className="px-3 py-2 font-medium">
                  <span className="sr-only">Incident / acknowledged</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-700/50">
              {rows.map((e) => {
                const det = detectorInfo(e.detector);
                return (
                  <tr key={e.id} className={cn("cursor-pointer hover:bg-ink-800/60", selectedId === e.id && "bg-ink-800")} onClick={() => onOpen(e.id)}>
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-300" title={fmtTime(e.ts, true)}>
                      <div className="tabular-nums">{fmtTime(e.ts)}</div>
                      <div className="text-[11px] text-slate-500">{timeAgo(e.ts)}</div>
                    </td>
                    <td className="px-3 py-2">
                      <SeverityBadge severity={e.severity} />
                    </td>
                    <td className="hidden px-3 py-2 text-xs text-slate-300 md:table-cell">{SOURCE_LABEL[e.source] ?? e.source}</td>
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-slate-200">{e.asset_id}</td>
                    <td className="max-w-[22rem] px-3 py-2">
                      <button
                        onClick={(ev) => {
                          ev.stopPropagation();
                          onOpen(e.id);
                        }}
                        className="text-left text-slate-100 hover:underline"
                        aria-label={`Open details: ${e.title}`}
                      >
                        {e.title}
                      </button>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        {e.classification && <span className="font-mono uppercase">{e.classification}</span>}
                        <span className="tabular-nums">{Math.round(e.confidence * 100)}% conf.</span>
                      </div>
                    </td>
                    <td className="hidden whitespace-nowrap px-3 py-2 text-xs text-slate-400 lg:table-cell">{det.kind === "rule" ? det.ruleId : det.kind === "model" ? "ML model" : det.kind === "baseline" ? "Baseline" : det.kind === "audit" ? "Audit log" : "–"}</td>
                    <td className="hidden px-3 py-2 xl:table-cell">
                      <div className="flex flex-wrap gap-1">
                        {e.mitre?.length ? e.mitre.map((t) => <TechniqueChip key={t.id} t={t} />) : <span className="text-xs text-slate-600">–</span>}
                      </div>
                    </td>
                    <td className="hidden px-3 py-2 lg:table-cell">
                      <OriginBadge origin={e.origin} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <span className="inline-flex items-center gap-1.5">
                        {e.incident_id && (
                          <Link href={`/app/incidents/${e.incident_id}`} onClick={(ev) => ev.stopPropagation()} title={`Linked to ${e.incident_id}`} aria-label={`Linked incident ${e.incident_id}`} className="text-violet-300 hover:text-white">
                            <Link2 size={14} />
                          </Link>
                        )}
                        {e.acknowledged && (
                          <span title="Acknowledged" className="text-emerald-400">
                            <CheckCircle2 size={14} aria-label="Acknowledged" />
                          </span>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink-700/60 px-4 py-2.5 text-xs text-slate-400">
        <span>
          {total.toLocaleString("en-US")} event{total === 1 ? "" : "s"}
          {clientClass && data && data.total > data.events.length ? <Badge className="ml-2">classification filter applied to the newest {data.events.length}</Badge> : null}
        </span>
        <span className="inline-flex items-center gap-2">
          <button onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0} aria-label="Previous page" className="rounded-md border border-ink-600 p-1 hover:bg-ink-800 disabled:opacity-40">
            <ChevronLeft size={14} />
          </button>
          <span className="tabular-nums">
            Page {page + 1} / {pages}
          </span>
          <button onClick={() => setPage((p) => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1} aria-label="Next page" className="rounded-md border border-ink-600 p-1 hover:bg-ink-800 disabled:opacity-40">
            <ChevronRight size={14} />
          </button>
        </span>
      </div>
    </Card>
  );
}
