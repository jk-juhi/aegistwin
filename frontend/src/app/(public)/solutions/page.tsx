import { Check, Minus } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Bullets, Callout, Container, PageHero, Section } from "@/components/marketing/blocks";
import { VERDICT_RULES } from "@/components/marketing/content";
import { StartDemoButton } from "@/components/marketing/StartDemoButton";
import { Badge, LinkButton } from "@/components/ui";
import { cn } from "@/lib/format";

export const metadata: Metadata = {
  title: "Solutions",
  description: "Three stories on simulated data: an operational issue, a possible security incident and an inconclusive case. The platform shows its evidence and says when it does not know.",
};

type Ev = { t: number; label: string; kind: "ops" | "sec" | "noise" };
function Timeline({ events, label }: { events: Ev[]; label: string }) {
  const col = { ops: "bg-amber-400 ring-amber-400/30", sec: "bg-violet-400 ring-violet-400/30", noise: "bg-slate-400 ring-slate-400/30" };
  const txt = { ops: "text-amber-200", sec: "text-violet-200", noise: "text-slate-300" };
  return (
    <figure className="rounded-xl border border-ink-700/70 bg-ink-900/70 p-4">
      <figcaption className="mb-3 text-xs uppercase tracking-wider text-slate-500">{label}</figcaption>
      {/* desktop: positioned markers on a time axis; mobile: plain ordered list */}
      <div className="relative hidden h-28 md:block" aria-hidden="true">
        <div className="absolute inset-x-0 top-9 h-px bg-ink-600" />
        {events.map((e, i) => (
          <div key={i} className="absolute top-0 -translate-x-1/2 text-center" style={{ left: `${((i + 0.5) / events.length) * 100}%` }}>
            <div className={cn("mx-auto mt-[30px] h-3 w-3 rounded-full ring-4", col[e.kind])} />
            <div className={cn("mt-1 w-36 text-xs leading-tight", txt[e.kind])}><span className="block font-mono text-slate-500">T+{e.t}s</span>{e.label}</div>
          </div>
        ))}
      </div>
      <ol className="space-y-2 text-sm md:sr-only">
        {events.map((e, i) => <li key={i} className="flex gap-3"><span className="w-12 shrink-0 font-mono text-xs text-slate-500">T+{e.t}s</span><span className={txt[e.kind]}>{e.label}</span></li>)}
      </ol>
      <div className="mt-3 flex flex-wrap gap-4 text-[11px] text-slate-400" aria-hidden="true">
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-amber-400" />operational</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-violet-400" />security</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-slate-400" />routine noise</span>
      </div>
    </figure>
  );
}

function Story({ id, n, tone, title, verdict, rule, scenario, intro, timeline, sees, concludes, wont }: {
  id: string; n: number; tone: "ops" | "sec" | "brand"; title: string; verdict: string; rule: string; scenario: string; intro: ReactNode; timeline: Ev[]; sees: ReactNode[]; concludes: ReactNode[]; wont: ReactNode[];
}) {
  return (
    <Section id={id} eyebrow={`Story ${n}`} title={title} tone={tone === "brand" ? "brand" : tone} className={n > 1 ? "border-t border-ink-700/50" : ""}>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Badge tone={tone === "ops" ? "ops" : tone === "sec" ? "sec" : "slate"}>Expected verdict: {verdict}</Badge>
        <Badge tone="slate">Rule {rule}</Badge>
        <Badge tone="warn">Simulated scenario <code className="font-mono">{scenario}</code></Badge>
      </div>
      <p className="mb-5 max-w-3xl leading-relaxed text-slate-300">{intro}</p>
      <Timeline events={timeline} label="Scripted timeline of the scenario: offsets from scenario start, markers evenly spaced (not to scale)" />
      <div className="mt-5 grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-ink-700/70 bg-ink-850/80 p-5"><h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white"><Minus size={15} className="text-slate-400" aria-hidden="true" />What the platform sees</h3><Bullets tone="slate" items={sees} /></div>
        <div className="rounded-xl border border-emerald-400/20 bg-ink-850/80 p-5"><h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white"><Check size={15} className="text-emerald-300" aria-hidden="true" />What it concludes</h3><Bullets tone="ok" items={concludes} /></div>
        <div className="rounded-xl border border-amber-400/20 bg-ink-850/80 p-5"><h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white"><span className="text-amber-300" aria-hidden="true">!</span>What it will not claim</h3><Bullets tone="ops" items={wont} /></div>
      </div>
    </Section>
  );
}

export default function SolutionsPage() {
  return (
    <>
      <PageHero eyebrow="Solutions" title="Three stories: what it concludes, and what it refuses to"
        lede="The three outcomes the correlation engine can reach, each shown with a scripted scenario you can launch yourself. They run on simulated data, so the verdicts demonstrate the method, not field accuracy."
        actions={<><StartDemoButton /><LinkButton href="/demo" variant="secondary">How the demo works</LinkButton></>} />
      <Container className="pt-6">
        <Callout title="How to read these stories">
          The timelines are the scripted scenario definitions from the code. The verdict shown is the one a correct system <i>should</i> reach; the Simulation Lab lists it next to what the engine actually produced, so you can check. Results can vary from run to run.
        </Callout>
      </Container>

      <Story id="operational" n={1} tone="ops" title="An operational issue: a machine wears out, nothing suspicious around it"
        verdict="operational issue" rule="R3" scenario="bearing_degradation"
        intro={<>Vibration, temperature and energy draw drift upward on one machine, the pattern of a worn bearing. A single failed operator login on the HMI happens in the same minute, which is routine and unrelated.</>} 
        timeline={[{ t: 0, label: "Fault ramps in on one machine", kind: "ops" }, { t: 6, label: "One failed operator login on the HMI", kind: "noise" }, { t: 35, label: "Fault at full strength, held ~70 s", kind: "ops" }]}
        sees={["An anomaly episode that meets the alarm persistence rule, with the sensors that deviate most", "Possibly failure-risk predictions rising on the same machine", "One low-severity login event on the HMI"]}
        concludes={["Operational evidence is substantial, security evidence is small: verdict “operational issue” by R3", "Recommends inspecting the machine at the next safe stop and opening a maintenance work order if the deviation persists", "Shows the deviating sensors and the failure-risk contributors as the explanation"]}
        wont={["That the login caused anything", "A remaining-life number for the machine: the RUL model is demonstrated on turbine data only", "That the diagnosis is correct for a real bearing: the fault physics are simulated"]} />

      <Story id="security" n={2} tone="sec" title="A possible security incident: an unapproved controller change, then a machine misbehaves"
        verdict="possible security incident" rule="R1" scenario="unauthorized_plc_change"
        intro={<>An off-hours login from an address never seen before, an unapproved program change on a controller, scan-like traffic at the OT core switch and a write to that controller are followed by abnormal behaviour on the machine it drives. Each signal alone is explainable. Together, close in time and in the asset graph, they are not.</>} 
        timeline={[{ t: 0, label: "Off-hours login, new IP (HMI)", kind: "sec" }, { t: 8, label: "Unapproved PLC program change", kind: "sec" }, { t: 10, label: "Scan-like burst at OT switch", kind: "sec" }, { t: 14, label: "Write to the PLC", kind: "sec" }, { t: 16, label: "Overload fault starts on its machine", kind: "ops" }]}
        sees={["Security evidence: login anomaly, configuration change, network burst, OT write", "Operational evidence: an alarm episode and failure risk on the machine under that controller", "A short topology path from the controller to the machine, and a security signal that precedes the operational one"]}
        concludes={["Both domains are substantial and the cross-domain link is strong enough: “possible security incident” by R1", "Hypotheses side by side: malicious activity affecting the process, operational degradation, or independent events that coincide, each with evidence for and against", "Safe next steps: check for an approved change, compare the controller program checksum with the last known-good backup (read-only)"]}
        wont={["That an attacker caused the machine fault: the report says the evidence is consistent with it, and that the content of the change is invisible to the engine", "That anything was contained: containment is a simulated record and needs human authorisation", "That risk or verdict strength is a probability: both are heuristic evidence strengths"]} />

      <Story id="inconclusive" n={3} tone="brand" title="Inconclusive: weak signals that merely coincide"
        verdict="inconclusive" rule="R4 / R5" scenario="coincidental_noise"
        intro={<>A mild sensor drift on one machine, one failed login and one probe event at a firewall, spread over more than a minute. This is what real plants produce all day. A system that raised a critical incident here would teach operators to ignore it.</>} 
        timeline={[{ t: 0, label: "Mild sensor drift begins", kind: "ops" }, { t: 45, label: "One failed login (HMI)", kind: "noise" }, { t: 70, label: "One probe event at the OT firewall", kind: "noise" }]}
        sees={["A weak anomaly episode, a single failed login and a single low-severity network event", "Weak temporal and topological links between them"]}
        concludes={["“Inconclusive”: no domain reaches its threshold (R5), or both do but the link is weak (R4: possibly two independent problems)", "For R5 the risk is capped at 54, so it is never shown as high or critical, and the domains are not compounded", "Recommends to keep monitoring and review each signal on its own, with no containment"]}
        wont={["That nothing is wrong: inconclusive means the evidence does not support a firm conclusion", "That these events are related, or unrelated", "Anything about causes"]} />

      <Section id="rules" eyebrow="The rules behind the verdicts" title="Five explicit rules, no hidden classifier" lede="The verdict is a transparent rule over three numbers: operational score (op), security score (sec) and cross-domain link strength (link)." className="border-t border-ink-700/50 bg-ink-900/40">
        <div className="overflow-x-auto rounded-xl border border-ink-700/70">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <caption className="sr-only">Verdict rules R1 to R5</caption>
            <thead className="bg-ink-850 text-xs uppercase tracking-wider text-slate-400"><tr><th scope="col" className="px-3 py-2.5">Rule</th><th scope="col" className="px-3 py-2.5">Condition</th><th scope="col" className="px-3 py-2.5">Verdict</th><th scope="col" className="px-3 py-2.5">Meaning</th></tr></thead>
            <tbody className="divide-y divide-ink-700/60 bg-ink-900/40">
              {VERDICT_RULES.map((r) => (
                <tr key={r.id} className="align-top">
                  <th scope="row" className="px-3 py-2.5 text-left font-mono font-semibold text-brand-300">{r.id}</th>
                  <td className="px-3 py-2.5 font-mono text-xs text-slate-300">{r.when}</td>
                  <td className="px-3 py-2.5"><Badge tone={r.tone === "sec" ? "sec" : r.tone === "ops" ? "ops" : "slate"}>{r.verdict.replace(/_/g, " ")}</Badge></td>
                  <td className="px-3 py-2.5 text-slate-400">{r.meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-sm text-slate-400">Formulas, priors and limits: <a href="/technology#correlation" className="text-brand-300 underline">correlation method</a>.</p>
      </Section>
    </>
  );
}
