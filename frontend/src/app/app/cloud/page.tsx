"use client";
import { CloudView } from "@/components/analytics/cloud-view";
import { PageHeader } from "@/components/ui";

export default function CloudPage() {
  return (
    <div>
      <PageHeader title="Cloud" subtitle="Simulated telemetry of the cloud assets that receive plant data: CPU, memory, egress, ingest rate and API error rate, with egress-spike detection (rule R-CLD-001)." />
      <CloudView />
    </div>
  );
}
