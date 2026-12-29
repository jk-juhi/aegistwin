"use client";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Fragment, useState } from "react";
import { Badge, Button, Card, Empty, Spinner, Table, Td, inputClass } from "@/components/ui";
import { fmtTime } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import { LoadError } from "./shared";

interface AuditEntry {
  id: number;
  ts: number;
  email: string | null;
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  result: string;
  ip: string | null;
  detail: Record<string, unknown> | null;
}

// Actions the backend writes to the audit log (grep of audit(...) calls); the field also accepts any other exact action name.
const KNOWN_ACTIONS = ["assistant_query", "demo_session_started", "event_acknowledged", "incident_comment", "incident_status", "login", "login_blocked_locked", "login_failed", "maintenance_created", "maintenance_updated", "model_promoted", "model_promotion_blocked", "model_rollback", "password_changed", "password_reset_completed", "password_reset_requested", "permission_denied", "profile_updated", "retrain_requested", "simulated_containment", "simulation_started", "simulation_stopped", "user_registered", "user_updated"];
const PAGE_SIZES = [25, 50, 100, 200];

export function AuditTab() {
  const [draft, setDraft] = useState({ action: "", email: "", result: "" });
  const [applied, setApplied] = useState(draft);
  const [limit, setLimit] = useState(50);
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const { data, error, loading, reload } = useFetch<{ entries: AuditEntry[] }>("/audit", { ...applied, limit, offset });
  const rows = data?.entries ?? [];

  return (
    <Card title="Audit log" subtitle="Security-relevant actions, newest first. Filters run on the server; the API does not return a total, so paging stops when a page is not full.">
      <form
        className="mb-4 flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setOffset(0);
          setOpen(null);
          setApplied(draft);
        }}
      >
        <label className="text-xs text-slate-400">
          <span className="mb-1 block">Action (exact)</span>
          <input list="audit-actions" className={`${inputClass} w-52`} value={draft.action} onChange={(e) => setDraft({ ...draft, action: e.target.value.trim() })} placeholder="any" />
          <datalist id="audit-actions">
            {KNOWN_ACTIONS.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </label>
        <label className="text-xs text-slate-400">
          <span className="mb-1 block">User e-mail contains</span>
          <input className={`${inputClass} w-52`} value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} placeholder="any" maxLength={120} />
        </label>
        <label className="text-xs text-slate-400">
          <span className="mb-1 block">Result</span>
          <select className={`${inputClass} w-32`} value={draft.result} onChange={(e) => setDraft({ ...draft, result: e.target.value })}>
            <option value="">any</option>
            <option value="ok">ok</option>
            <option value="denied">denied</option>
          </select>
        </label>
        <label className="text-xs text-slate-400">
          <span className="mb-1 block">Rows per page</span>
          <select
            className={`${inputClass} w-24`}
            value={limit}
            onChange={(e) => {
              setLimit(+e.target.value);
              setOffset(0);
            }}
          >
            {PAGE_SIZES.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <Button type="submit" size="md">
          Apply filters
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            const empty = { action: "", email: "", result: "" };
            setDraft(empty);
            setApplied(empty);
            setOffset(0);
          }}
        >
          Reset
        </Button>
      </form>

      {loading && !data ? (
        <Spinner />
      ) : error && !data ? (
        <LoadError error={error} retry={reload} what="the audit log" />
      ) : rows.length === 0 ? (
        <Empty>{offset > 0 ? "No more entries." : "No audit entries match these filters."}</Empty>
      ) : (
        <>
          <Table head={["", "Time", "User", "Action", "Resource", "Result", "IP"]}>
            {rows.map((a) => {
              const isOpen = open === a.id;
              const hasDetail = a.detail && Object.keys(a.detail).length > 0;
              return (
                <Fragment key={a.id}>
                  <tr className="align-top">
                    <Td className="w-6 pr-0">
                      {hasDetail && (
                        <button type="button" onClick={() => setOpen(isOpen ? null : a.id)} aria-expanded={isOpen} aria-label={`${isOpen ? "Hide" : "Show"} details of entry ${a.id}`} className="rounded p-0.5 text-slate-400 hover:text-white">
                          {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        </button>
                      )}
                    </Td>
                    <Td className="whitespace-nowrap text-xs text-slate-300">{fmtTime(a.ts, true)}</Td>
                    <Td className="max-w-[14rem] truncate text-xs" >{a.email ?? "–"}</Td>
                    <Td><code className="text-xs text-slate-100">{a.action}</code></Td>
                    <Td className="text-xs text-slate-300">{a.resource_type ? `${a.resource_type}${a.resource_id ? `: ${a.resource_id}` : ""}` : "–"}</Td>
                    <Td><Badge tone={a.result === "ok" ? "ok" : "bad"}>{a.result}</Badge></Td>
                    <Td className="whitespace-nowrap font-mono text-xs text-slate-400">{a.ip ?? "–"}</Td>
                  </tr>
                  {isOpen && hasDetail && (
                    <tr>
                      <td colSpan={7} className="bg-ink-900/60 px-4 py-2">
                        <pre className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-xs text-slate-300">{JSON.stringify(a.detail, null, 2)}</pre>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </Table>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>
              Rows {offset + 1}–{offset + rows.length}
              {loading && " · loading…"}
            </span>
            <span className="flex items-center gap-2">
              <Button size="sm" variant="secondary" disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - limit))}>
                Previous
              </Button>
              <Button size="sm" variant="secondary" disabled={rows.length < limit || loading} onClick={() => setOffset(offset + limit)}>
                Next
              </Button>
              <Button size="sm" variant="ghost" onClick={reload}>
                Refresh
              </Button>
            </span>
          </div>
        </>
      )}
    </Card>
  );
}
