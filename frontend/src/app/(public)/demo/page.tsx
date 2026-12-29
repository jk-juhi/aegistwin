import type { Metadata } from "next";
import { Callout, Container, PageHero, Section, Steps } from "@/components/marketing/blocks";
import { DemoLauncher } from "@/components/marketing/DemoLauncher";
import { Badge, LinkButton } from "@/components/ui";

export const metadata: Metadata = {
  title: "Live demo",
  description: "Start a one-click guest session on a simulated plant and walk through the scenario “Unauthorised PLC change + abnormal machine behaviour” step by step. Guest data is shared and not private.",
};

export default function DemoPage() {
  return (
    <>
      <PageHero eyebrow="Live demo" tone="ops" title="Explore the platform on a simulated plant"
        lede="The guest demo needs no sign-up. You get an analyst account on a plant that is entirely simulated, with models trained on public datasets. Follow the walkthrough below, or just look around: the app has an in-app guided tour." />
      <Container className="-mt-2 pt-8"><DemoLauncher /></Container>

      <Section id="what-you-get" eyebrow="What you get" title="Guest session at a glance" className="pb-4">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-ink-700/70 bg-ink-850/80 p-5"><h3 className="font-semibold text-white">Role: analyst</h3><p className="mt-2 text-sm leading-relaxed text-slate-400">Sees operational and security data, reads full incident reports, runs both kinds of simulation and records simulated containment. It cannot administer users, the audit log or the model registry, and its profile is read-only.</p></div>
          <div className="rounded-xl border border-ink-700/70 bg-ink-850/80 p-5"><h3 className="font-semibold text-white">Live simulated data</h3><p className="mt-2 text-sm leading-relaxed text-slate-400">A simulator ticks once per second. Right after the server starts, charts may have little history. Each machine is deliberately not scored for about 20 s after it starts, and the UI says “warming up”.</p></div>
          <div className="rounded-xl border border-amber-400/25 bg-ink-850/80 p-5"><h3 className="font-semibold text-white">Shared and not private</h3><p className="mt-2 text-sm leading-relaxed text-slate-400">All guests share one account and one plant. Other people&apos;s scenarios and incidents may be visible to you and yours to them. A session lasts 12 hours by default.</p></div>
        </div>
      </Section>

      <Section id="scenario" eyebrow="End-to-end walkthrough" tone="sec" title="Unauthorised PLC change + abnormal machine behaviour"
        lede="The scenario that shows the whole pipeline: security evidence, machine evidence, correlation, an explained verdict and safe next steps. It runs about two minutes and takes one click to launch."
        className="border-t border-ink-700/50">
        <div className="mb-6 flex flex-wrap gap-2"><Badge tone="warn">Simulated scenario</Badge><Badge tone="sec">Expected verdict: possible security incident (rule R1)</Badge><Badge tone="slate">Needs analyst role (the guest has it)</Badge></div>
        <Steps items={[
          { title: "Start the guest demo", body: <>Use the button above. You land on the <b className="text-slate-200">Dashboard</b>: machines, alarms, open incidents and a permanent “simulated data” badge. Use <b className="text-slate-200">Take the tour</b> in the top bar for a guided overview.</> },
          { title: "Open the Simulation Lab and pick the scenario", body: <>Choose <b className="text-slate-200">Unauthorised PLC change + abnormal machine behaviour</b> and a target machine (for example CNC-01). The lab lists the verdict a correct system should reach. Launching it only injects simulated events inside AEGISTWIN; nothing leaves the platform.</>, tag: <Badge tone="sec">Simulation Lab</Badge> },
          { title: "Watch the scripted attack unfold (T+0 to T+16 s)", body: <>At T+0 an off-hours login from a new address appears on the engineering workstation. At T+8 an unapproved program change is made on the controller of your chosen machine. At T+10 scan-like traffic hits the OT core switch, at T+14 a write reaches the controller, and at T+16 an overload fault begins on the machine it drives.</>, tag: <Badge tone="sec">Cybersecurity</Badge> },
          { title: "See the machine react", body: <>On the Digital Twin and the machine&apos;s page, readings drift away from rated values. The anomaly score rises, but no alarm fires yet: the alarm rule needs persistent evidence (K of the last N one-second decisions), by design. Expect an alarm roughly a minute into the scenario, not instantly.</>, tag: <Badge tone="ops">Machines</Badge> },
          { title: "Open the incident the correlation engine creates", body: <>Under <b className="text-slate-200">Incidents</b> the new incident shows its verdict and the rule behind it (R1: operational and security evidence are both substantial and linked). Read the timeline, the hypotheses with evidence for and against, and the recommended safe actions.</>, tag: <Badge tone="brand">Incidents</Badge> },
          { title: "Inspect the evidence graph", body: <>On <b className="text-slate-200">Cross-domain Intelligence</b> each link between a security event and the machine anomaly is broken into time, topology, mechanism prior and confidence, so you can see why the engine connected them and how strong the link is.</>, tag: <Badge tone="brand">Intelligence</Badge> },
          { title: "Ask the AI analyst", body: <>Try “Why is this machine flagged?” or “What should I check first?”. Answers cite the platform&apos;s own data. The analyst is read-only; it cannot change incidents or contain anything.</>, tag: <Badge tone="ok">AI Analyst</Badge> },
          { title: "Check what it did not claim", body: <>The report says the evidence is <i>consistent with</i> a possible security incident and lists “independent events that coincide” as a competing hypothesis. Containment can only be recorded as a <i>simulated</i> step. Then launch <b className="text-slate-200">Coincidental weak signals</b> and compare: the engine should end at “inconclusive”.</> },
        ]} />
        <Callout className="mt-8" title="What you are looking at, honestly">
          The scenario is scripted by the project authors and the machine fault is injected by the same simulator, so the correlation is easy to find by construction. The demo shows how evidence is gathered, linked and explained, and how uncertainty is reported. It does not show how often this would work on a real plant.
        </Callout>
        <div className="mt-6 flex flex-wrap gap-3"><LinkButton href="/solutions" variant="secondary">See the three outcomes</LinkButton><LinkButton href="/technology#correlation" variant="secondary">Read the correlation method</LinkButton></div>
      </Section>
    </>
  );
}
