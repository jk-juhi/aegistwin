"use client";
import { LifecycleTab } from "@/components/analytics/lifecycle";
import { ModelsTab } from "@/components/analytics/models-tab";
import { MonitoringTab } from "@/components/analytics/monitoring";
import { PlatformAnalytics } from "@/components/analytics/platform";
import { TabPanel, useTabParam } from "@/components/analytics/common";
import { PageHeader, Tabs } from "@/components/ui";

const TABS = ["platform", "models", "monitoring", "lifecycle"] as const;
type Tab = (typeof TABS)[number];
const LABELS: { key: Tab; label: string }[] = [
  { key: "platform", label: "Platform analytics" },
  { key: "models", label: "Models" },
  { key: "monitoring", label: "Monitoring" },
  { key: "lifecycle", label: "Lifecycle" },
];

export default function AnalyticsPage() {
  const [tab, setTab] = useTabParam<Tab>(TABS, "platform");
  return (
    <div>
      <PageHeader title="Analytics & Models" subtitle="Measured behaviour of this demo platform, the registered ML models with their evaluation reports and limitations, live drift monitoring, and (for administrators) the controlled model lifecycle." />
      <Tabs tabs={LABELS} value={tab} onChange={setTab} />
      {tab === "platform" && <TabPanel id="Platform analytics"><PlatformAnalytics /></TabPanel>}
      {tab === "models" && <TabPanel id="Models"><ModelsTab /></TabPanel>}
      {tab === "monitoring" && <TabPanel id="Monitoring"><MonitoringTab /></TabPanel>}
      {tab === "lifecycle" && <TabPanel id="Lifecycle"><LifecycleTab /></TabPanel>}
    </div>
  );
}
