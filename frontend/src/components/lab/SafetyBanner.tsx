import { ShieldCheck } from "lucide-react";

export function SafetyBanner() {
  return (
    <div role="note" className="mb-5 flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-100">
      <ShieldCheck size={18} className="mt-0.5 shrink-0 text-emerald-300" aria-hidden="true" />
      <p>
        <b>Scenarios run entirely inside AEGISTWIN: they inject simulated telemetry and events. No network scans, exploitation or traffic to real systems is ever generated.</b>
      </p>
    </div>
  );
}
