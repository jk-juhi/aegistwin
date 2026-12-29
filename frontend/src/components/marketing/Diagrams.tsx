// Diagrams drawn with Tailwind + inline SVG (no images). Server-compatible.
import { ArrowDown, ArrowRight, Boxes, Brain, Cloud, Database, FileSearch, Gauge, Layers, Radar, ShieldAlert, ShieldCheck, Wrench } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/format";

/* ------------------------------------------------------------------ silos -> one picture */
export function SilosDiagram() {
  const col = (tone: "ops" | "sec", title: string, team: string, items: string[]) => {
    const c = tone === "ops" ? { b: "border-amber-400/30", t: "text-amber-300", d: "bg-amber-400" } : { b: "border-violet-400/30", t: "text-violet-300", d: "bg-violet-400" };
    return (
      <div className={cn("rounded-xl border bg-ink-850/80 p-5", c.b)}>
        <div className={cn("text-xs font-semibold uppercase tracking-widest", c.t)}>{title}</div>
        <div className="mt-1 text-sm text-slate-400">{team}</div>
        <ul className="mt-4 space-y-2 text-sm text-slate-300">
          {items.map((i) => <li key={i} className="flex gap-2.5"><span className={cn("mt-2 h-1.5 w-1.5 shrink-0 rounded-full", c.d)} aria-hidden="true" />{i}</li>)}
        </ul>
      </div>
    );
  };
  return (
    <div className="grid items-stretch gap-4 md:grid-cols-[1fr_auto_1fr]">
      {col("ops", "Machine health", "Maintenance and operations", ["Vibration, temperature, pressure, energy", "Alarms and work orders", "Tool: historian or SCADA trend view"])}
      <div className="flex items-center justify-center gap-2 py-1 md:flex-col md:py-0" aria-hidden="true">
        <span className="h-px w-10 border-t border-dashed border-slate-600 md:h-full md:min-h-6 md:w-px md:flex-1 md:border-l md:border-t-0" />
        <span className="rounded-full border border-dashed border-amber-400/40 px-3 py-1 text-xs text-amber-200 md:[writing-mode:vertical-rl] md:py-3">no shared view</span>
        <span className="h-px w-10 border-t border-dashed border-slate-600 md:h-full md:min-h-6 md:w-px md:flex-1 md:border-l md:border-t-0" />
      </div>
      {col("sec", "Cyber risk", "IT / OT security", ["Logins, firewall and network events", "Controller and configuration changes", "Tool: SIEM or network monitor"])}
    </div>
  );
}

/* ------------------------------------------------------------------ pipeline */
const STEPS: { icon: ReactNode; title: string; body: string; chips: string[]; tone: string }[] = [
  { icon: <Database size={18} />, title: "Data", body: "Per-second telemetry from simulated machines; security events from simulated logins, controller changes and replayed KDD99 traffic.", chips: ["telemetry 1 Hz", "auth / OT / network events"], tone: "text-sky-300 bg-sky-500/10 ring-sky-400/30" },
  { icon: <Radar size={18} />, title: "Detection", body: "Anomaly score and failure risk per machine; rules and classifiers for security events. An alarm needs persistent evidence, not one spike.", chips: ["anomaly", "failure risk", "rules + ML"], tone: "text-amber-300 bg-amber-400/10 ring-amber-400/30" },
  { icon: <Layers size={18} />, title: "Correlation", body: "Evidence is linked by time, asset topology and a mechanism prior into an evidence graph; clusters become candidate incidents.", chips: ["time × topology × prior"], tone: "text-violet-300 bg-violet-400/10 ring-violet-400/30" },
  { icon: <FileSearch size={18} />, title: "Explanation", body: "One of three verdicts by explicit rules R1–R5, hypotheses with evidence for and against, and caveats. Correlation is not causation.", chips: ["verdict", "hypotheses", "caveats"], tone: "text-sky-300 bg-sky-500/10 ring-sky-400/30" },
  { icon: <ShieldCheck size={18} />, title: "Safe action", body: "Advisory next steps for people to verify. Containment is simulated and would need human authorisation.", chips: ["advisory", "human decides"], tone: "text-emerald-300 bg-emerald-400/10 ring-emerald-400/30" },
];

export function PipelineDiagram() {
  return (
    <ol className="grid gap-0 md:grid-cols-5 md:gap-3" aria-label="Processing pipeline">
      {STEPS.map((s, i) => (
        <li key={s.title} className="relative flex gap-4 pb-6 md:block md:pb-0">
          {/* connector: vertical on mobile, horizontal on desktop */}
          {i < STEPS.length - 1 && (
            <>
              <span className="absolute left-[19px] top-11 h-[calc(100%-2.75rem)] w-px bg-gradient-to-b from-ink-600 to-transparent md:hidden" aria-hidden="true" />
              <span className="absolute left-12 right-[-0.75rem] top-5 hidden h-px bg-[repeating-linear-gradient(90deg,#2a3b5c_0_6px,transparent_6px_11px)] md:block" aria-hidden="true" />
              <ArrowRight size={14} className="absolute -right-3.5 top-[13px] hidden text-slate-500 md:block" aria-hidden="true" />
            </>
          )}
          <div className={cn("relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset", s.tone)}>{s.icon}</div>
          <div className="md:mt-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Step {i + 1}</div>
            <h3 className="text-base font-semibold text-white">{s.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{s.body}</p>
            <ul className="mt-2.5 flex flex-wrap gap-1.5">{s.chips.map((c) => <li key={c} className="rounded-md bg-ink-800 px-2 py-0.5 font-mono text-[11px] text-slate-300">{c}</li>)}</ul>
          </div>
        </li>
      ))}
    </ol>
  );
}

/* ------------------------------------------------------------------ architecture */
function Box({ icon, title, children, tone = "slate", className }: { icon?: ReactNode; title: string; children?: ReactNode; tone?: "slate" | "brand" | "ops" | "sec" | "ok"; className?: string }) {
  const b = { slate: "border-ink-600", brand: "border-sky-400/35", ops: "border-amber-400/35", sec: "border-violet-400/35", ok: "border-emerald-400/35" }[tone];
  const t = { slate: "text-slate-300", brand: "text-sky-300", ops: "text-amber-300", sec: "text-violet-300", ok: "text-emerald-300" }[tone];
  return (
    <div className={cn("rounded-lg border bg-ink-900/80 p-3", b, className)}>
      <div className={cn("flex items-center gap-2 text-sm font-semibold", t)}>{icon}{title}</div>
      {children && <div className="mt-1 text-xs leading-relaxed text-slate-400">{children}</div>}
    </div>
  );
}
const Flow = ({ label }: { label: string }) => (
  <div className="flex items-center justify-center gap-2 py-1 text-[11px] text-slate-500 md:flex-col md:self-center md:px-1" aria-hidden="true">
    <ArrowDown size={14} className="md:hidden" /><ArrowRight size={14} className="hidden md:block" />
    <span className="font-mono">{label}</span>
  </div>
);

export function ArchitectureDiagram() {
  return (
    <figure className="rounded-2xl border border-ink-700/70 bg-ink-850/60 p-4 sm:p-6">
      <div className="grid gap-2 md:grid-cols-[1fr_auto_1.6fr_auto_1fr] md:items-stretch">
        <div className="flex flex-col gap-2">
          <Box tone="brand" icon={<Gauge size={15} />} title="Browser">
            Next.js 16 / React 19 app. Digital twin in Three.js, charts in Recharts. Same-origin requests, so the session cookie is httpOnly.
          </Box>
          <Box tone="slate" icon={<Brain size={15} />} title="Public pages">These marketing and docs pages read only <code className="font-mono">/api/public/*</code>.</Box>
        </div>
        <Flow label="REST + WebSocket" />
        <div className="rounded-xl border border-ink-600 bg-ink-900/60 p-3">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-white"><Boxes size={15} className="text-sky-300" aria-hidden="true" />FastAPI service</div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Box tone="slate" title="API layer">Auth, RBAC on every route, CSRF header, rate limits, audit log, WebSocket hub (1 Hz frames).</Box>
            <Box tone="brand" title="AI analyst">Retrieval over platform docs and reports plus read-only tools. Optional LLM; labelled rule-based fallback.</Box>
          </div>
          <div className="mt-2 rounded-lg border border-dashed border-ink-600 p-2">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Engine, one tick per second</div>
            <div className="grid gap-1.5 sm:grid-cols-2">
              <Box tone="ops" icon={<Wrench size={14} />} title="1 Simulator">Machines, faults, scripted scenarios, auth / OT / network events.</Box>
              <Box tone="ops" icon={<Radar size={14} />} title="2 Inference">Five models from the registry; checksum verified at load.</Box>
              <Box tone="sec" icon={<ShieldAlert size={14} />} title="3 Detection">Alarm persistence rule, security rules, MITRE mapping.</Box>
              <Box tone="sec" icon={<Layers size={14} />} title="4 Correlation">Evidence graph, verdict rules R1–R5, incident report.</Box>
            </div>
          </div>
        </div>
        <Flow label="SQL / files" />
        <div className="flex flex-col gap-2">
          <Box tone="ok" icon={<Database size={15} />} title="PostgreSQL">Assets, readings, predictions, events, incidents, users, sessions, audit log, contact messages.</Box>
          <Box tone="ok" icon={<Cloud size={15} />} title="Model registry">Versioned artifacts with checksums, evaluation reports, promotion gate and rollback.</Box>
        </div>
      </div>
      <figcaption className="mt-4 text-xs text-slate-500">Everything the engine consumes is produced by the simulator or replayed from public datasets. There is no connector to real equipment.</figcaption>
    </figure>
  );
}
