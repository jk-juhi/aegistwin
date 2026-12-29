"use client";
import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown, Lock } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AssetLink } from "@/components/asset";
import { StatusBadge, VerdictBadge } from "@/components/incident";
import type { IncidentSummary } from "@/components/incident";
import { Button, Card, Empty, ErrorBox, PageHeader, SeverityBadge, SimBadge, Spinner, Table, Td, inputClass } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { SEVERITY_ORDER, cn, fmtTime, timeAgo, verdictLabel } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import { useLive } from "@/lib/live";

const STATUSES = ["open", "investigating", "contained", "resolved", "false_positive"];
const PAGE = 15;
type SortKey = "id" | "severity" | "verdict" | "risk" | "asset" | "status" | "created";

const sortValue = (i: IncidentSummary, k: SortKey): number | string => {
  switch (k) {
    case "id": return i.id;
    case "severity": return SEVERITY_ORDER.indexOf(i.severity);
    case "verdict": return i.verdict;
    case "risk": return i.risk_score;
    case "asset": return i.primary_asset_id;
    case "status": return STATUSES.indexOf(i.status);
    case "created": return i.created_at;
  }
};

export default function IncidentsPage() {
  const { can, user } = useAuth();
  const allowed = can("read:incident_summary");
  const [status, setStatus] = useState("");
  const [severity, setSeverity] = useState("");
  const [verdict, setVerdict] = useState("");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "created", dir: -1 });
  const [page, setPage] = useState(0);

  useEffect(() => { const t = setTimeout(() => { setQ(text.trim()); setPage(0); }, 300); return () => clearTimeout(t); }, [text]);

  const res = useFetch<{ incidents: IncidentSummary[]; detail_access: boolean }>(allowed ? "/incidents" : null, { status, severity, verdict, q, limit: 200 }, { intervalMs: 15000 });
  const { subscribe } = useLive();
  const reloadRef = useRef(res.reload);
  reloadRef.current = res.reload;
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = subscribe((m) => { if (m.type === "incident") { if (t) clearTimeout(t); t = setTimeout(() => reloadRef.current(), 600); } });
    return () => { off(); if (t) clearTimeout(t); };
  }, [subscribe]);

  const rows = useMemo(() => {
    const r = [...(res.data?.incidents ?? [])];
    r.sort((a, b) => { const x = sortValue(a, sort.key), y = sortValue(b, sort.key); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir || (a.created_at < b.created_at ? 1 : -1); });
    return r;
  }, [res.data, sort]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const cur = Math.min(page, pages - 1);
  const shown = rows.slice(cur * PAGE, cur * PAGE + PAGE);
  const detail = res.data?.detail_access ?? can("read:incidents");
  const filtered = !!(status || severity || verdict || q);

  const th = (key: SortKey, label: string) => {
    const active = sort.key === key;
    return (
      <button type="button" className={cn("inline-flex items-center gap-1 uppercase tracking-wider hover:text-white", active && "text-sky-300")} aria-label={`Sort by ${label}${active ? (sort.dir === 1 ? ", ascending" : ", descending") : ""}`}
        onClick={() => { setSort((s) => (s.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: key === "id" || key === "asset" || key === "created" || key === "risk" || key === "severity" ? -1 : 1 })); setPage(0); }}>
        {label}{active ? sort.dir === 1 ? <ArrowUp size={12} aria-hidden /> : <ArrowDown size={12} aria-hidden /> : <ArrowUpDown size={12} className="opacity-40" aria-hidden />}
      </button>
    );
  };

  if (!allowed) {
    return (<><PageHeader title="Incidents" /><Empty>Your role cannot view incidents (it needs the <code>read:incident_summary</code> permission).</Empty></>);
  }
  const forbidden = res.error instanceof ApiError && res.error.status === 403;

  return (
    <>
      <PageHeader title="Incidents" subtitle="Incidents are created by the cross-domain correlation engine from machine-health and security evidence. Every incident here comes from simulated or replayed data." actions={<SimBadge />} />

      {res.data && !detail && (
        <div role="note" className="mb-4 flex items-start gap-3 rounded-xl border border-slate-500/30 bg-slate-500/10 p-3.5 text-sm text-slate-200">
          <Lock size={16} className="mt-0.5 shrink-0 text-slate-400" aria-hidden />
          <p>Your role (<b>{user?.role}</b>) sees incident <b>summaries only</b>. Evidence, the score breakdown, hypotheses and the report need the <code>read:incidents</code> permission (engineer, analyst or admin), so the rows below have no detail link.</p>
        </div>
      )}

      <Card pad={false}>
        <div className="flex flex-wrap items-end gap-3 border-b border-ink-700/60 p-3">
          <label className="min-w-[180px] flex-1 text-xs text-slate-400">Search
            <input className={cn(inputClass, "mt-1")} value={text} onChange={(e) => setText(e.target.value)} placeholder="id, title or summary text" type="search" />
          </label>
          <Select label="Status" value={status} onChange={(v) => { setStatus(v); setPage(0); }} options={STATUSES.map((s) => [s, s.replace("_", " ")])} />
          <Select label="Severity" value={severity} onChange={(v) => { setSeverity(v); setPage(0); }} options={["critical", "high", "medium", "low"].map((s) => [s, s])} />
          <Select label="Verdict" value={verdict} onChange={(v) => { setVerdict(v); setPage(0); }} options={Object.entries(verdictLabel)} />
          {filtered && <Button variant="ghost" size="sm" onClick={() => { setStatus(""); setSeverity(""); setVerdict(""); setText(""); setQ(""); setPage(0); }}>Clear filters</Button>}
        </div>

        {forbidden ? <div className="p-4"><Empty>Your role cannot list incidents.</Empty></div>
          : res.error && !res.data ? <div className="p-4"><ErrorBox error={res.error} retry={res.reload} /></div>
          : res.loading && !res.data ? <div className="px-4"><Spinner label="Loading incidents…" /></div>
          : rows.length === 0 ? (
            <div className="p-4">
              <Empty>
                {filtered ? <>No incident matches these filters.</> : <>
                  <p className="font-medium text-slate-200">No incidents yet.</p>
                  <p className="mt-1">Incidents appear when correlated evidence forms an actionable cluster. On a healthy simulated fleet there are none. Launch a scenario in the <Link href="/app/simulation-lab" className="underline">Simulation Lab</Link> to create one (about 20–60 s later).</p>
                </>}
              </Empty>
            </div>
          ) : (
            <>
              <Table head={[th("id", "Incident"), "Title", th("severity", "Severity"), th("verdict", "Verdict"), th("risk", "Risk"), th("asset", "Primary asset"), th("status", "Status"), th("created", "Created")]}>
                {shown.map((i) => (
                  <tr key={i.id} className="align-top hover:bg-ink-800/40">
                    <Td className="whitespace-nowrap font-mono text-xs">{detail ? <Link href={`/app/incidents/${i.id}`} className="text-sky-300 hover:underline">{i.id}</Link> : <span title="Summary only for your role">{i.id}</span>}</Td>
                    <Td className="min-w-[260px] max-w-[460px]">
                      {detail ? <Link href={`/app/incidents/${i.id}`} className="font-medium text-slate-100 hover:underline">{i.title}</Link> : <span className="font-medium text-slate-100">{i.title}</span>}
                      {!detail && <p className="mt-1 line-clamp-3 text-xs text-slate-400">{i.summary}</p>}
                      <div className="mt-0.5 text-[11px] text-slate-500">{i.n_evidence} evidence item{i.n_evidence === 1 ? "" : "s"}{i.simulated ? " · simulated" : ""}</div>
                    </Td>
                    <Td><SeverityBadge severity={i.severity} /></Td>
                    <Td><VerdictBadge verdict={i.verdict} /></Td>
                    <Td className="font-mono text-sm tabular-nums"><span className="inline-flex items-center gap-2"><span>{i.risk_score.toFixed(0)}</span><span className="h-1.5 w-12 overflow-hidden rounded-full bg-ink-700" aria-hidden><span className="block h-full rounded-full bg-sky-400" style={{ width: `${Math.min(100, i.risk_score)}%` }} /></span></span></Td>
                    <Td className="whitespace-nowrap"><AssetLink id={i.primary_asset_id} /></Td>
                    <Td><StatusBadge status={i.status} /></Td>
                    <Td className="whitespace-nowrap text-xs text-slate-300"><time dateTime={i.created_at} title={fmtTime(i.created_at, true)}>{fmtTime(i.created_at, true)}</time><div className="text-[11px] text-slate-500">{timeAgo(i.created_at)}</div></Td>
                  </tr>
                ))}
              </Table>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink-700/60 px-3 py-2 text-xs text-slate-400">
                <span>{rows.length} incident{rows.length === 1 ? "" : "s"}{rows.length >= 200 ? " (latest 200 matching – narrow the filters to see older ones)" : ""} · showing {cur * PAGE + 1}–{Math.min(rows.length, cur * PAGE + PAGE)}{res.loading ? " · refreshing…" : ""}</span>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" size="sm" disabled={cur === 0} onClick={() => setPage(cur - 1)}>Previous</Button>
                  <span aria-live="polite">Page {cur + 1} / {pages}</span>
                  <Button variant="secondary" size="sm" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>Next</Button>
                </div>
              </div>
            </>
          )}
      </Card>
      <p className="mt-3 text-xs text-slate-500">The table refreshes automatically when the live feed reports a new or updated incident. Severity and verdict come from the correlation engine and are heuristic: see the <Link href="/app/intelligence" className="underline">methodology</Link>.</p>
    </>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: (readonly [string, string])[] | string[][] }) {
  return (
    <label className="min-w-[130px] flex-1 text-xs text-slate-400 sm:flex-none">{label}
      <select className={cn(inputClass, "mt-1 sm:w-auto sm:min-w-[130px]")} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">All</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}
