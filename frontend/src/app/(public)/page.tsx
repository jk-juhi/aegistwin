import { Bot, Boxes, Brain, GitMerge, Network, ShieldAlert, Wrench } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Bullets, Callout, Container, Eyebrow, IconCard, Section } from "@/components/marketing/blocks";
import { PipelineDiagram, SilosDiagram } from "@/components/marketing/Diagrams";
import { RoleCards } from "@/components/marketing/Roles";
import { SimVsReal } from "@/components/marketing/SimVsReal";
import { StartDemoButton } from "@/components/marketing/StartDemoButton";
import { TwinHero } from "@/components/marketing/TwinHero";
import { LiveNumbers } from "@/components/marketing/transparency";
import { LinkButton } from "@/components/ui";

export const metadata: Metadata = {
  title: { absolute: "AEGISTWIN – See Beyond the Machine. Predict. Protect. Optimize." },
  description: "A demonstration platform that connects machine health and industrial cyber risk: digital twin, predictive maintenance, cross-domain correlation and an AI analyst. All data is simulated or replayed from public datasets.",
};

export default function Landing() {
  return (
    <>
      {/* ---------------------------------------------------------------- hero */}
      <div className="bg-grid relative overflow-hidden border-b border-ink-700/50">
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-brand-500/[0.07] via-transparent to-ink-950" aria-hidden="true" />
        <Container className="relative grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[1.25fr_1fr] lg:gap-10 lg:py-20">
          <div>
            <Eyebrow>AI industrial intelligence · demonstration environment</Eyebrow>
            <h1 className="mt-3 text-4xl font-semibold leading-[1.1] tracking-tight text-white sm:text-5xl lg:text-[2.9rem] xl:text-5xl">
              See Beyond the Machine. <span className="block bg-gradient-to-r from-sky-300 via-sky-400 to-violet-400 bg-clip-text text-transparent">Predict. Protect. Optimize.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
              AEGISTWIN puts machine health and cyber risk on one asset graph. A digital twin, predictive-maintenance models and a correlation engine show <em className="not-italic text-white">why</em> something looks wrong, and say so plainly when the evidence is not enough to conclude.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <LinkButton href="/demo" className="px-5 py-2.5 text-base">Explore Live Demo</LinkButton>
              <LinkButton href="/technology" variant="secondary" className="px-5 py-2.5 text-base">Explore the Technology</LinkButton>
            </div>
            <ul className="mt-6 max-w-xl space-y-2 text-sm text-slate-400">
              <li className="flex gap-2.5"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" aria-hidden="true" /><span>No sign-up needed for the guest demo.</span></li>
              <li className="flex gap-2.5"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" aria-hidden="true" /><span>Every machine, reading and attack is <b className="text-amber-200">simulated</b> or replayed from public datasets.</span></li>
              <li className="flex gap-2.5"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" aria-hidden="true" /><span>Model metrics are shown with their limitations, straight from the API.</span></li>
            </ul>
          </div>
          <TwinHero />
        </Container>
      </div>

      {/* ---------------------------------------------------------------- problem */}
      <Section id="problem" eyebrow="The problem" title="Machine health and cyber risk are watched in separate silos"
        lede="A bearing that runs hot and an unapproved controller change a few minutes earlier land in two tools owned by two teams. Each signal looks explainable alone. Together they may tell a different story, and nobody is looking at both.">
        <SilosDiagram />
        <p className="mt-6 max-w-3xl text-sm leading-relaxed text-slate-400">
          AEGISTWIN keeps both streams on one asset graph and one timeline, scores how strongly they are linked, and reports the result as a hypothesis with evidence for and against, never as a verdict of attack.
        </p>
      </Section>

      {/* ---------------------------------------------------------------- pillars */}
      <Section id="pillars" eyebrow="What it does" title="Three pillars, one evidence trail" className="border-t border-ink-700/50">
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-xl border border-amber-400/25 bg-ink-850/80 p-6">
            <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-amber-400/10 text-amber-300 ring-1 ring-inset ring-amber-400/25" aria-hidden="true"><Wrench size={20} /></div>
            <h3 className="text-lg font-semibold text-white">Predictive maintenance</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">Spot drift before a stop.</p>
            <Bullets tone="ops" className="mt-4" items={[
              "Per-second anomaly score per machine, with the sensors that deviate most.",
              "Failure risk from a model trained on AI4I 2020, with the top contributing features.",
              "Remaining useful life with prediction intervals, replayed on NASA C-MAPSS engines.",
              "A health index that is a formula you can read, not a hidden score.",
            ]} />
          </div>
          <div className="rounded-xl border border-violet-400/25 bg-ink-850/80 p-6">
            <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-violet-400/10 text-violet-300 ring-1 ring-inset ring-violet-400/25" aria-hidden="true"><ShieldAlert size={20} /></div>
            <h3 className="text-lg font-semibold text-white">Industrial cybersecurity</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">Defensive monitoring of the OT / IT boundary.</p>
            <Bullets tone="sec" className="mt-4" items={[
              "Documented detection rules for logins, controller changes and network behaviour, mapped to MITRE ATT&CK as a triage aid.",
              "Network-event classifier and authentication anomaly detector alongside the rules.",
              "Scripted attack scenarios that only exist inside the platform. It never scans or attacks anything.",
              "Containment is recorded as a simulated step and needs a human decision.",
            ]} />
          </div>
          <div className="rounded-xl border border-sky-400/25 bg-ink-850/80 p-6">
            <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-sky-400/10 text-sky-300 ring-1 ring-inset ring-sky-400/25" aria-hidden="true"><Brain size={20} /></div>
            <h3 className="text-lg font-semibold text-white">Cross-domain intelligence</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">The link between the two, explained.</p>
            <Bullets tone="brand" className="mt-4" items={[
              <><b className="text-white">Correlation engine</b>: evidence linked by time, topology and mechanism prior; verdict by rules R1–R5.</>,
              <><b className="text-white">Digital twin</b>: a 3D floor plan of the simulated plant with live status and risk.</>,
              <><b className="text-white">AI analyst</b>: answers from the platform&apos;s own data with citations, read-only, and says when it cannot check something.</>,
              "Incident reports separate facts, hypotheses, safe next steps and caveats.",
            ]} />
          </div>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <IconCard icon={<Boxes size={18} />} title="Digital twin" tone="brand">One 3D view of machines, controllers, network and cloud, coloured by status and risk.</IconCard>
          <IconCard icon={<GitMerge size={18} />} title="Says when it does not know" tone="sec">Weak or unlinked evidence ends as “inconclusive”, with risk capped below high.</IconCard>
          <IconCard icon={<Bot size={18} />} title="Shows its work" tone="ops">Every score links to the evidence, formula and rule that produced it.</IconCard>
        </div>
      </Section>

      {/* ---------------------------------------------------------------- how it works */}
      <Section id="how" eyebrow="How it works" title="From raw signals to a safe next step" lede="Five stages, each inspectable in the app. Nothing is acted on automatically." className="border-t border-ink-700/50">
        <PipelineDiagram />
        <p className="mt-8 text-sm">
          <Link href="/technology#correlation" className="font-medium text-brand-300 hover:text-brand-200">Read the correlation method, formula included →</Link>
        </p>
      </Section>

      {/* ---------------------------------------------------------------- real numbers */}
      <Section id="numbers" eyebrow="See it with real numbers" title="The models, as measured" tone="ok"
        lede="This strip is fetched from the running API when you open the page. Nothing here is typed in by hand, and weak results are shown next to strong ones."
        className="border-t border-ink-700/50 bg-ink-900/40">
        <LiveNumbers />
      </Section>

      {/* ---------------------------------------------------------------- simulated vs real */}
      <Section id="honesty" eyebrow="Honest by design" title="What is simulated and what is real" tone="ops" className="border-t border-ink-700/50">
        <SimVsReal />
        <Callout className="mt-5" title="No claims beyond this">
          No customers, testimonials, logos, uptime figures, prices or certifications appear on this site because none exist. This is demonstration software, not for operational or safety use.
        </Callout>
      </Section>

      {/* ---------------------------------------------------------------- roles */}
      <Section id="roles" eyebrow="Access control" title="Four roles, enforced on the server" tone="sec"
        lede="The interface hides what a role cannot use, and the API refuses it as well. New accounts start as viewers; the guest demo is an analyst on simulated data." className="border-t border-ink-700/50 bg-ink-900/40">
        <RoleCards />
        <p className="mt-5 text-sm"><Link href="/documentation#roles" className="font-medium text-brand-300 hover:text-brand-200">See the full permission matrix →</Link></p>
      </Section>

      {/* ---------------------------------------------------------------- final CTA */}
      <section aria-labelledby="cta-h" className="border-t border-ink-700/50 py-16 sm:py-20">
        <Container className="text-center">
          <Network size={28} className="mx-auto text-brand-300" aria-hidden="true" />
          <h2 id="cta-h" className="mx-auto mt-4 max-w-2xl text-2xl font-semibold tracking-tight text-white sm:text-3xl">Run the unauthorised-PLC-change scenario yourself</h2>
          <p className="mx-auto mt-3 max-w-2xl leading-relaxed text-slate-400">Start a guest session, launch a scenario in the Simulation Lab and read the incident report the platform writes, including the evidence that argues against its own hypothesis.</p>
          <div className="mt-7 flex flex-wrap items-start justify-center gap-3">
            <StartDemoButton />
            <LinkButton href="/documentation" variant="secondary">Read the documentation</LinkButton>
          </div>
          <p className="mx-auto mt-4 max-w-xl text-xs leading-relaxed text-slate-500">The guest account is shared by all visitors. Data and incidents in it are not private, and everything is simulated.</p>
        </Container>
      </section>
    </>
  );
}
