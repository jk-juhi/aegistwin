"use client";
import { Check, Compass, FlaskConical, X } from "lucide-react";
import Link from "next/link";
import { Badge, Button, Card, ErrorBox, Spinner, btnClass } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { fmtTime } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import { useLive } from "@/lib/live";
import { PERMISSION_TEXT, ROLE_TEXT } from "./permissions";

interface PublicStatus {
  engine_running: boolean;
  models_loaded: number;
  simulated: boolean;
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-700/50 py-2 text-sm last:border-0">
      <dt className="text-slate-400">{k}</dt>
      <dd className="text-slate-100">{children}</dd>
    </div>
  );
}

export function EnvironmentTab() {
  const { user } = useAuth();
  const pub = useFetch<PublicStatus>("/public/status", undefined, { intervalMs: 15000 });
  const live = useLive();
  if (!user) return null;
  const has = new Set(user.permissions);
  const can = Object.keys(PERMISSION_TEXT).filter((p) => has.has(p));
  const cannot = Object.keys(PERMISSION_TEXT).filter((p) => !has.has(p));
  const unknown = user.permissions.filter((p) => !(p in PERMISSION_TEXT));

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <Card title="Simulated environment">
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-sm text-amber-100">
            Everything in this deployment is <b>simulated</b> or replayed from public datasets (AI4I 2020, NASA C-MAPSS, KDD Cup 99). No real plant data or customer data is processed. Containment actions are simulated, and the platform never scans or attacks anything.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => window.dispatchEvent(new CustomEvent("aegis:start-tour"))}>
              <Compass size={14} aria-hidden="true" /> Take the guided tour
            </Button>
            <Link href="/app/analytics" className={btnClass("secondary", "sm")}>
              <FlaskConical size={14} aria-hidden="true" /> Model evaluations and limitations
            </Link>
          </div>
        </Card>

        <Card title="Platform status" subtitle="From the public status endpoint and your live connection.">
          {pub.loading && !pub.data ? (
            <Spinner />
          ) : pub.error && !pub.data ? (
            <ErrorBox error={pub.error} retry={pub.reload} />
          ) : (
            <dl>
              <Row k="Simulation engine">{pub.data?.engine_running ? <Badge tone="ok">running</Badge> : <Badge tone="bad">not running</Badge>}</Row>
              <Row k="Data source">{pub.data?.simulated ? <Badge tone="warn">simulated</Badge> : "–"}</Row>
              <Row k="Models loaded">{pub.data?.models_loaded ?? "–"}</Row>
              <Row k="Live stream (WebSocket)">
                {live.status === "open" ? <Badge tone="ok">connected</Badge> : live.status === "connecting" ? <Badge tone="warn">connecting</Badge> : <Badge tone="bad">offline</Badge>}
              </Row>
              <Row k="Last telemetry frame">{live.frame ? fmtTime(live.frame.ts) : "–"}</Row>
            </dl>
          )}
        </Card>
      </div>

      <Card title="Your role and permissions" subtitle={`Signed in as ${user.email}`}>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="brand" className="capitalize">{user.role}</Badge>
          {user.is_demo && <Badge tone="warn">guest demo</Badge>}
        </div>
        <p className="mt-1.5 text-xs text-slate-400">{ROLE_TEXT[user.role] ?? ""}</p>
        <h3 className="mb-1.5 mt-4 text-xs font-semibold uppercase tracking-wider text-slate-400">What you can do</h3>
        <ul className="space-y-1.5 text-sm">
          {can.map((p) => (
            <li key={p} className="flex items-start gap-2 text-slate-200">
              <Check size={15} className="mt-0.5 shrink-0 text-emerald-400" aria-hidden="true" /> <span>{PERMISSION_TEXT[p]} <code className="ml-1 rounded bg-ink-800 px-1 text-[11px] text-slate-500">{p}</code></span>
            </li>
          ))}
          {unknown.map((p) => (
            <li key={p} className="flex items-start gap-2 text-slate-200">
              <Check size={15} className="mt-0.5 shrink-0 text-emerald-400" aria-hidden="true" /> <code className="rounded bg-ink-800 px-1 text-[11px]">{p}</code>
            </li>
          ))}
          {can.length === 0 && unknown.length === 0 && <li className="text-slate-400">No permissions.</li>}
        </ul>
        {cannot.length > 0 && (
          <>
            <h3 className="mb-1.5 mt-4 text-xs font-semibold uppercase tracking-wider text-slate-400">Not available to your role</h3>
            <ul className="space-y-1.5 text-sm">
              {cannot.map((p) => (
                <li key={p} className="flex items-start gap-2 text-slate-400">
                  <X size={15} className="mt-0.5 shrink-0 text-slate-600" aria-hidden="true" /> {PERMISSION_TEXT[p]}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-slate-500">New accounts start as viewers; an administrator can change a role.</p>
          </>
        )}
      </Card>
    </div>
  );
}
