import type { Metadata } from "next";
import { Bullets, Callout, Container, IconCard, PageHero, Section } from "@/components/marketing/blocks";
import { LinkButton } from "@/components/ui";

export const metadata: Metadata = {
  title: "About",
  description: "What AEGISTWIN is and is not: an honest project statement about a demonstration platform for machine health plus industrial cybersecurity, built on simulated data and public datasets.",
};

export default function AboutPage() {
  return (
    <>
      <PageHero eyebrow="About" title="A demonstration, described honestly"
        lede="AEGISTWIN is a software project that shows how machine-health evidence and industrial cyber evidence can be combined, explained and, when necessary, left unresolved. It is not a company's product page." />
      <Section id="what" eyebrow="What it is" title="Project statement" narrow>
        <div className="space-y-4 leading-relaxed text-slate-300">
          <p>AEGISTWIN is demonstration software: a digital twin of a <b className="text-white">simulated</b> factory, predictive-maintenance and security-detection models trained on public datasets, a correlation engine that links the two kinds of evidence, and an AI analyst that answers from the platform&apos;s own data.</p>
          <p>It exists to explore one question: when a machine misbehaves shortly after a suspicious controller change, how should a system present that, so that operators can see the evidence, the competing explanations and the limits of what is known? The answer implemented here is explicit rules, visible formulas and a verdict called “inconclusive” whenever the evidence does not justify more.</p>
        </div>
      </Section>
      <Section id="principles" eyebrow="Principles" title="What the project holds itself to" className="border-t border-ink-700/50 bg-ink-900/40">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <IconCard title="Label what is simulated" tone="ops">Every screen and every dataset-derived record says where it came from. Nothing simulated is presented as real.</IconCard>
          <IconCard title="Show the measurements" tone="ok">Model quality comes from evaluation reports served by the API, with limitations beside it. Weak results are shown.</IconCard>
          <IconCard title="Association, not proof" tone="sec">Reports say “consistent with” and “possible”. They never claim an attack was confirmed or that something caused something else.</IconCard>
          <IconCard title="Defensive and human-led" tone="brand">The platform never scans or attacks anything, and containment is a simulated record that needs a person&apos;s decision.</IconCard>
        </div>
      </Section>
      <Section id="not" eyebrow="What it is not" title="Plain statements" narrow tone="ops" className="border-t border-ink-700/50">
        <Bullets tone="ops" items={[
          "There are no customers, pilots, case studies, testimonials or partners, and none are implied anywhere on this site.",
          "There is no uptime figure, pricing, service-level promise, certification or independent security audit, because there is no commercial service.",
          "It is not connected to any real plant, and it has no connectors to real equipment.",
          "It is not suitable for operational, safety-critical or security-monitoring use.",
          "No team, company history or credentials are claimed on this page: it describes the software, not the people behind it.",
        ]} />
        <Callout className="mt-6" tone="info" title="Status">
          Version 0.1.0 (the API reports the same). Some features depend on operator configuration: the AI analyst uses a language model only if an API key is configured and otherwise answers by rules and says so, and password-reset e-mails need a mail server.
        </Callout>
      </Section>
      <Section id="sources" eyebrow="Built on" title="Public data and open tooling" narrow className="border-t border-ink-700/50 bg-ink-900/40">
        <p className="leading-relaxed text-slate-300">The models are trained on AI4I 2020 (UCI, CC BY 4.0), NASA C-MAPSS FD001 (NASA Prognostics Center of Excellence; licence not specified on its catalogue page) and KDD Cup 1999 (UCI, CC BY 4.0). Dataset details, licences and quality reports are on the <a href="/technology#data" className="text-brand-300 underline">technology page</a>.</p>
      </Section>
      <section className="border-t border-ink-700/50 py-14">
        <Container className="flex flex-wrap items-center justify-between gap-4">
          <div><h2 className="text-xl font-semibold text-white">Questions or corrections?</h2><p className="mt-1 text-sm text-slate-400">Send a message. It is stored in the demo database; there is no automated reply.</p></div>
          <div className="flex flex-wrap gap-3"><LinkButton href="/contact">Contact</LinkButton><LinkButton href="/demo" variant="secondary">Explore Live Demo</LinkButton></div>
        </Container>
      </section>
    </>
  );
}
