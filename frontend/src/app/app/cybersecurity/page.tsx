"use client";
import { useCallback, useMemo, useState } from "react";
import { AssetHeat } from "@/components/security/AssetHeat";
import { EventDrawer } from "@/components/security/EventDrawer";
import { EventFeed } from "@/components/security/EventFeed";
import { MitreView } from "@/components/security/MitreView";
import { RulesCatalog } from "@/components/security/RulesCatalog";
import { SeverityChart } from "@/components/security/SeverityChart";
import { Denied, SEV_COLOR, isForbidden } from "@/components/security/shared";
import { TopCards } from "@/components/security/TopCards";
import type { AssetLite, MitreTech, RuleDef, SecEventsResp, SecSummary } from "@/components/security/types";
import { Card, ErrorBox, PageHeader, SimBadge, Spinner, Stat, Tabs } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useFetch } from "@/lib/hooks";

type Win = "15" | "60" | "360" | "1440";
const WINDOWS: { key: Win; label: string }[] = [
  { key: "15", label: "15 min" },
  { key: "60", label: "1 h" },
  { key: "360", label: "6 h" },
  { key: "1440", label: "24 h" },
];
type Tab = "feed" | "mitre" | "rules";
const SEVS = ["critical", "high", "medium", "low", "info"] as const;

export default function CybersecurityPage() {
  const { can, loading: authLoading } = useAuth();
  if (authLoading) return <Spinner />;
  if (!can("read:security")) {
    return (
      <Denied title="Cybersecurity" needs="read:security">
        <p>
          Security events, detection rules and the ATT&amp;CK view are available to the <b className="text-slate-100">analyst</b> and <b className="text-slate-100">admin</b> roles. Operations roles can still follow the effect of security activity through incident summaries.
        </p>
      </Denied>
    );
  }
  return <SecurityView />;
}

function SecurityView() {
  const [win, setWin] = useState<Win>("60");
  const [tab, setTab] = useState<Tab>("feed");
  const [showInfo, setShowInfo] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [highlightRule, setHighlightRule] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [assetRequest, setAssetRequest] = useState<{ id: string; n: number } | null>(null);
  const minutes = Number(win);
  const windowLabel = WINDOWS.find((w) => w.key === win)!.label;

  const summary = useFetch<SecSummary>("/security/summary", { minutes }, { intervalMs: 10000 });
  const alerts = useFetch<SecEventsResp>("/security/events", { minutes, alerts_only: true, limit: 500 }, { intervalMs: 15000 });
  const notable = useFetch<SecEventsResp>("/security/events", { minutes, severity: "low", limit: 500 }, { intervalMs: 15000 });
  const rules = useFetch<{ rules: RuleDef[] }>("/security/rules");
  const mitre = useFetch<{ techniques: MitreTech[] }>("/security/mitre", undefined, { intervalMs: 30000 });
  const assets = useFetch<{ assets: AssetLite[] }>("/assets");

  const assetList = useMemo(() => [...(assets.data?.assets ?? [])].sort((a, b) => a.id.localeCompare(b.id)), [assets.data]);
  const ruleList = useMemo(() => rules.data?.rules ?? [], [rules.data]);
  const hits = useMemo(() => {
    if (!alerts.data) return null;
    const h: Record<string, number> = {};
    for (const e of alerts.data.events) if (e.classification) h[e.classification] = (h[e.classification] ?? 0) + 1;
    return h;
  }, [alerts.data]);

  const forbidden = [summary.error, alerts.error, rules.error].some(isForbidden);
  const openRule = useCallback((id: string) => {
    setOpenId(null);
    setHighlightRule(id);
    setTab("rules");
    setTimeout(() => document.getElementById(`rule-${id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 80);
  }, []);
  const pickAsset = useCallback((id: string) => {
    setAssetRequest((r) => ({ id, n: (r?.n ?? 0) + 1 }));
    setTab("feed");
    setTimeout(() => document.getElementById("event-feed")?.scrollIntoView({ block: "start", behavior: "smooth" }), 80);
  }, []);
  const changed = useCallback(() => {
    setRefreshKey((k) => k + 1);
    summary.reload();
    alerts.reload();
  }, [summary, alerts]);

  if (forbidden) return <Denied title="Cybersecurity" needs="read:security" />;

  const s = summary.data;
  const alertsTotal = alerts.data?.total;
  const hiCrit = s ? s.by_severity.high + s.by_severity.critical : null;
  const capped = (alerts.data && alerts.data.total > alerts.data.events.length) || (notable.data && notable.data.total > notable.data.events.length);

  return (
    <div>
      <PageHeader
        title="Cybersecurity"
        subtitle="Defensive monitoring view. Events are produced by rules and ML detectors from simulated telemetry and a replayed public dataset; wording here describes what evidence is consistent with, never a confirmed attack."
        actions={
          <>
            <SimBadge />
            <Tabs tabs={WINDOWS} value={win} onChange={setWin} />
          </>
        }
      />

      {summary.error && !s ? (
        <ErrorBox error={summary.error} retry={summary.reload} />
      ) : !s ? (
        <Spinner label="Loading security summary…" />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Stat label={`Events · ${windowLabel}`} value={s.total.toLocaleString("en-US")} hint={`${s.by_severity.info} informational`} />
            <Stat label="Rule alerts" value={alertsTotal === undefined ? "–" : alertsTotal.toLocaleString("en-US")} hint="detection-rule hits" />
            <Stat label="Open high/critical" value={s.open_alerts} tone={s.open_alerts > 0 ? "bad" : "ok"} hint="alerts not yet acknowledged" />
            <Stat label="High + critical events" value={hiCrit ?? "–"} tone={hiCrit ? "warn" : "default"} hint="events, all sources" />
            <div className="col-span-2 rounded-xl border border-ink-700/70 bg-ink-850/80 p-4 lg:col-span-1">
              <div className="text-xs uppercase tracking-wider text-slate-400">By severity</div>
              <ul className="mt-2 space-y-0.5 text-xs">
                {SEVS.map((k) => (
                  <li key={k} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-slate-300">
                      <span className="inline-block h-2 w-2 rounded-sm" style={{ background: SEV_COLOR[k] }} />
                      {k}
                    </span>
                    <span className="tabular-nums text-slate-200">{s.by_severity[k] ?? 0}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-3">
            <Card className="min-w-0 lg:col-span-2" title="Event rate" subtitle={`Events per ${s.bucket_s >= 60 ? `${Math.round(s.bucket_s / 60)} min` : `${s.bucket_s} s`}, stacked by severity`}>
              <SeverityChart summary={s} showInfo={showInfo} />
            </Card>
            <Card className="min-w-0" title="Per-asset security heat" subtitle="Which assets have recent security activity">
              <AssetHeat summary={s} events={notable.data?.events ?? []} assets={assetList} windowLabel={windowLabel} onPick={pickAsset} />
            </Card>
          </div>

          <TopCards summary={s} alerts={alerts.data?.events ?? null} rules={ruleList} windowLabel={windowLabel} />
          {capped && <p className="text-[11px] text-slate-500">Some per-asset and per-rule counts use the newest 500 matching events only.</p>}
        </div>
      )}

      <div className="mt-6">
        <Tabs
          tabs={[
            { key: "feed", label: "Live event feed" },
            { key: "mitre", label: "MITRE ATT&CK" },
            { key: "rules", label: `Detection rules${ruleList.length ? ` (${ruleList.length})` : ""}` },
          ]}
          value={tab}
          onChange={setTab}
        />
        <div className="mt-3">
          <div id="event-feed" hidden={tab !== "feed"} className="scroll-mt-20">
            <EventFeed windowMin={minutes} showInfo={showInfo} onShowInfo={setShowInfo} assets={assetList} rules={ruleList} selectedId={openId} onOpen={setOpenId} refreshKey={refreshKey} assetRequest={assetRequest} />
          </div>
          {tab === "mitre" && (
            <Card title="MITRE ATT&CK coverage" subtitle="Which techniques our detection rules cover, and which labels were seen in the last 24 hours">
              {mitre.error && !mitre.data ? <ErrorBox error={mitre.error} retry={mitre.reload} /> : !mitre.data ? <Spinner /> : <MitreView techniques={mitre.data.techniques} rules={ruleList} />}
            </Card>
          )}
          {tab === "rules" && (
            <Card title="Detection rules catalogue" subtitle="Rules implemented in the detection engine">
              {rules.error && !rules.data ? <ErrorBox error={rules.error} retry={rules.reload} /> : !rules.data ? <Spinner /> : <RulesCatalog rules={ruleList} hits={hits} windowLabel={windowLabel} highlight={highlightRule} />}
            </Card>
          )}
        </div>
      </div>

      <p className="mt-6 max-w-4xl text-xs leading-relaxed text-slate-500">
        ML labels such as DOS, PROBE, R2L and U2R come from a classifier trained on the public KDD Cup 1999 benchmark; its test records are replayed as network connections on simulated assets. Benchmark categories are not verdicts on real traffic. Authentication anomaly scores come from a model trained on simulated logins. Treat every event as a signal for analyst review.
      </p>

      <EventDrawer eventId={openId} rules={ruleList} onClose={() => setOpenId(null)} onOpenEvent={setOpenId} onOpenRule={openRule} onChanged={changed} />
    </div>
  );
}
