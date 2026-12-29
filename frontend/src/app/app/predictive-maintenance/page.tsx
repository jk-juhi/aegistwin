"use client";
import { useCallback, useState } from "react";
import { PageHeader, Tabs } from "@/components/ui";
import { useTabParam, TabPanel } from "@/components/analytics/common";
import { PdmFleet } from "@/components/analytics/pdm-fleet";
import { PdmRul } from "@/components/analytics/pdm-rul";
import { PdmWhatIf } from "@/components/analytics/pdm-whatif";
import { PdmWorkOrders, type Prefill } from "@/components/analytics/pdm-workorders";
import type { PdmOverview } from "@/components/analytics/types";
import { useAuth } from "@/lib/auth";
import { useFetch } from "@/lib/hooks";

const TABS = ["fleet", "whatif", "rul", "orders"] as const;
type Tab = (typeof TABS)[number];
const LABELS: { key: Tab; label: string }[] = [
  { key: "fleet", label: "Fleet priority" },
  { key: "whatif", label: "What-if sandbox" },
  { key: "rul", label: "Remaining useful life" },
  { key: "orders", label: "Work orders" },
];

export default function PredictiveMaintenancePage() {
  const { can, user } = useAuth();
  const [tab, setTab] = useTabParam<Tab>(TABS, "fleet");
  const overview = useFetch<PdmOverview>("/predictive-maintenance", undefined, { intervalMs: 3000 });
  const [prefill, setPrefill] = useState<Prefill | null>(null);
  const canWrite = can("write:maintenance");

  const createOrder = useCallback((assetId: string) => {
    setPrefill({ asset_id: assetId, source: "model_recommendation", nonce: Date.now() });
    setTab("orders");
  }, [setTab]);

  return (
    <div>
      <PageHeader
        title="Predictive maintenance"
        subtitle="Which simulated machine should be looked at first, what the failure-risk model would say for any operating point, and a remaining-useful-life explorer on a public benchmark."
      />
      <Tabs tabs={LABELS} value={tab} onChange={setTab} />
      {tab === "fleet" && <TabPanel id="Fleet priority"><PdmFleet state={overview} canWrite={canWrite} onCreateOrder={createOrder} /></TabPanel>}
      {tab === "whatif" && <TabPanel id="What-if sandbox"><PdmWhatIf /></TabPanel>}
      {tab === "rul" && <TabPanel id="Remaining useful life"><PdmRul /></TabPanel>}
      {tab === "orders" && <TabPanel id="Work orders"><PdmWorkOrders machines={overview.data?.assets ?? []} canWrite={canWrite} role={user?.role ?? "–"} prefill={prefill} /></TabPanel>}
    </div>
  );
}
