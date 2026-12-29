import type { Metadata } from "next";
import { ArchitectureDiagram } from "@/components/marketing/Diagrams";
import { Bullets, Callout, CodeBlock, Container, DataTable, Mono, PageHero, Section } from "@/components/marketing/blocks";
import { LIMITATIONS, SOURCES, VERDICT_RULES } from "@/components/marketing/content";
import { DataQualityReports } from "@/components/marketing/DataQualityReports";
import { TechModels } from "@/components/marketing/TechModels";
import { StatusChip } from "@/components/marketing/transparency";
import { Badge, LinkButton } from "@/components/ui";

export const metadata: Metadata = {
  title: "Technology",
  description: "Architecture, public data sources and licences, the five models with their measured metrics and limitations, the correlation method with its formula, the security and privacy model, and an honest list of limitations.",
};

const NAV = [["architecture", "Architecture"], ["data", "Data and licences"], ["models", "Models"], ["correlation", "Correlation"], ["security", "Security and privacy"], ["limitations", "Limitations"]] as const;

const PRIORS: [string, string, string][] = [
  ["sensor anomaly", "failure risk", "0.95"],
  ["configuration change", "sensor anomaly", "0.90"],
  ["OT write", "sensor anomaly", "0.90"],
  ["network event", "sensor anomaly", "0.50"],
  ["authentication", "sensor anomaly", "0.45"],
  ["cloud", "sensor anomaly", "0.25"],
  ["configuration change", "OT write", "0.90"],
  ["authentication", "configuration change", "0.80"],
  ["any pair not listed", "", "0.30"],
];

export default function TechnologyPage() {
  const S = Object.values(SOURCES);
  return (
    <>
      <PageHero eyebrow="Technology" title="How it works, what it was trained on, and where it stops"
        lede="Everything below can be checked: the data sources and their licences, the formulas, the models' measured metrics (fetched live from the API) and the limitations that come with them."
        actions={<><LinkButton href="/demo">Explore Live Demo</LinkButton><LinkButton href="/documentation" variant="secondary">Documentation</LinkButton></>}>
        <nav aria-label="On this page" className="mt-8">
          <ul className="flex flex-wrap gap-2 text-sm">{NAV.map(([id, l]) => <li key={id}><a href={`#${id}`} className="inline-block rounded-full border border-ink-600 px-3 py-1 text-slate-300 hover:bg-ink-800 hover:text-white">{l}</a></li>)}</ul>
        </nav>
      </PageHero>

      {/* ------------------------------------------------------------- architecture */}
      <Section id="architecture" eyebrow="Architecture" title="A web app, an API service and a one-second engine" lede="The browser never talks to the engine directly. Everything goes through the API, which checks your role on every call.">
        <ArchitectureDiagram />
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-ink-700/70 bg-ink-850/80 p-5"><h3 className="font-semibold text-white">Stack</h3><Bullets className="mt-3" tone="brand" items={["Frontend: Next.js 16, React 19, TypeScript, Tailwind, Recharts, Three.js", "Backend: Python, FastAPI, SQLAlchemy, PostgreSQL", "ML: scikit-learn and XGBoost with a file-based, checksummed model registry"]} /></div>
          <div className="rounded-xl border border-ink-700/70 bg-ink-850/80 p-5"><h3 className="font-semibold text-white">Realtime</h3><Bullets className="mt-3" tone="brand" items={["One engine tick per second: simulate, score, apply the alarm rule, correlate", "Telemetry frames reach the browser over a WebSocket authorised by a short-lived token", "Predictions, events and incidents are persisted, so history survives a refresh"]} /></div>
          <div className="rounded-xl border border-ink-700/70 bg-ink-850/80 p-5"><h3 className="font-semibold text-white">Model lifecycle</h3><Bullets className="mt-3" tone="brand" items={["Artifacts carry a checksum that is verified before loading", "Retraining registers a candidate; it is never promoted automatically", "Promotion needs an admin and passes a metric gate; rollback restores the previous version"]} /></div>
        </div>
      </Section>

      {/* ------------------------------------------------------------- data */}
      <Section id="data" eyebrow="Data sources" title="Three public datasets and one simulator" lede="Licences below were read from the dataset pages and are repeated in the repository's quality reports. Where a licence is unclear, this page says so." className="border-t border-ink-700/50 bg-ink-900/40" tone="ops">
        <div className="grid gap-4 lg:grid-cols-2">
          {S.map((d) => (
            <article key={d.name} className="rounded-xl border border-ink-700/70 bg-ink-850/80 p-5">
              <h3 className="font-semibold text-white">{d.name}</h3>
              <p className="mt-1 text-xs text-slate-500">{d.cite}</p>
              <dl className="mt-3 space-y-2 text-sm">
                <div><dt className="inline font-medium text-slate-300">Licence: </dt><dd className="inline text-slate-400">{d.licence}</dd></div>
                <div><dt className="inline font-medium text-slate-300">Facts: </dt><dd className="inline text-slate-400">{d.facts}</dd></div>
                <div><dt className="inline font-medium text-slate-300">Used for: </dt><dd className="inline text-slate-400">{d.use}</dd></div>
                <div><dt className="inline font-medium text-amber-300/90">Caveat: </dt><dd className="inline text-slate-400">{d.caveat}</dd></div>
              </dl>
              {d.url && <p className="mt-3 text-sm"><a href={d.url} target="_blank" rel="noreferrer noopener" className="text-brand-300 underline">Dataset page</a></p>}
            </article>
          ))}
        </div>
        <h3 className="mb-3 mt-8 text-sm font-semibold uppercase tracking-wider text-slate-400">Full data-quality reports (loaded on demand from the API)</h3>
        <DataQualityReports />
      </Section>

      {/* ------------------------------------------------------------- models */}
      <Section id="models" eyebrow="Models" title="Five models, as measured" tone="ok"
        lede={<>Fetched live from <Mono>/api/public/transparency</Mono>. Each card shows the active version, the metrics from its held-out evaluation and its stated limitations. Treat every score as a benchmark result, not a field result.</>} className="border-t border-ink-700/50">
        <div className="mb-5"><StatusChip /></div>
        <TechModels />
        <Callout className="mt-6" title="Why some scores look so high">
          AI4I 2020 labels follow explicit rules and KDD Cup 99 is an easy, old benchmark, so strong scores there mostly show that the pipeline recovers known rules. The sensor and authentication detectors are scored on simulated data written by the same authors. None of these numbers predicts performance on a real plant.
        </Callout>
      </Section>

      {/* ------------------------------------------------------------- correlation */}
      <Section id="correlation" eyebrow="Cross-domain correlation" title="Linking machine evidence and security evidence, explainably" tone="sec"
        lede="Evidence nodes (sensor-anomaly episodes, failure-risk predictions, security events) are connected by an explicit pairwise weight. Connected clusters become candidate incidents and get one of three verdicts." className="border-t border-ink-700/50 bg-ink-900/40">
        <CodeBlock label="Method (as implemented in the correlation engine)">{`edge weight    w(i,j) = temporal(Δt) × topology(a_i, a_j) × type_prior(k_i, k_j) × √(conf_i × conf_j)
               × 1.1 if a security signal precedes the operational deviation;  w ≤ 1
temporal(Δt)   = exp(−|Δt| / 90 s)
topology(a,b)  = exp(−d / 3)    d = shortest-path distance in the asset graph
                                (controls / network links cost 1, physical process links 1.5)
graph          edges with w ≥ 0.12; connected components are candidate incidents
noisyOR(x…)    = 1 − ∏(1 − xᵢ)
op score       = noisyOR(severity × confidence of operational evidence), discounted
                 for assets with many earlier alarm episodes
sec score      = noisyOR(severity × confidence of security evidence)
                 near-duplicates (same asset, source, type within 60 s) merge into one burst;
                 its severity grows only logarithmically with the count
link           = weight of the strongest operational↔security edge
risk (0–100)   = 100 × min(1, noisyOR(op, sec) × (1 + 0.25·link)) × (0.85 + 0.03·criticality)
inconclusive   noisyOR(op, sec) → max(op, sec), no link synergy; rule R5 is capped at 54`}</CodeBlock>

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <div className="min-w-0">
            <h3 className="mb-3 font-semibold text-white">Verdict rules</h3>
            <DataTable caption="Verdict rules" head={["Rule", "When", "Verdict"]} rows={VERDICT_RULES.map((r) => [<span key="i" className="font-mono text-brand-300">{r.id}</span>, <span key="w" className="font-mono text-xs">{r.when}</span>, <Badge key="v" tone={r.tone === "sec" ? "sec" : r.tone === "ops" ? "ops" : "slate"}>{r.verdict.replace(/_/g, " ")}</Badge>])} />
          </div>
          <div className="min-w-0">
            <h3 className="mb-3 font-semibold text-white">Mechanism priors (examples)</h3>
            <DataTable caption="Examples of type priors" head={["Evidence kind", "with", "Prior"]} rows={PRIORS.map(([a, b, p]) => [a, b || "–", <span key="p" className="font-mono">{p}</span>])} />
            <p className="mt-2 text-xs text-slate-500">Priors are set by domain judgement, not learned from data. Same-kind pairs default to 0.8 for operational and 0.7 for security evidence.</p>
          </div>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-ink-700/70 bg-ink-850/80 p-5">
            <h3 className="font-semibold text-white">Design choices that keep it honest</h3>
            <Bullets className="mt-3" tone="sec" items={[
              "Only anomaly episodes that satisfy the alarm persistence rule count as evidence: stray single spikes are not incidents.",
              "Repeated identical events are one burst, not independent proof; before this rule, nine low-severity probes once looked like certainty.",
              "No synergy bonus when the verdict is inconclusive: weak, mixed evidence cannot compound into a high risk.",
              "When both kinds of evidence are present, the report includes a hypothesis of “independent events that coincide” with its own plausibility.",
            ]} />
          </div>
          <Callout tone="bad" title="Correlation is not causation">
            The engine measures how close in time, topology and mechanism two pieces of evidence are. That makes a hypothesis stronger or weaker. It does not prove one thing caused another, and it cannot see what a controller change actually did. Reports therefore use “consistent with” and “possible”, never “caused by” or “attack confirmed”. Scores are heuristic evidence strengths, not calibrated probabilities.
          </Callout>
        </div>
      </Section>

      {/* ------------------------------------------------------------- security */}
      <Section id="security" eyebrow="Security and privacy" title="How the demo protects accounts and what it stores" className="border-t border-ink-700/50">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-xl border border-ink-700/70 bg-ink-850/80 p-5"><h3 className="font-semibold text-white">Authentication</h3><Bullets className="mt-3" tone="ok" items={["Passwords hashed with bcrypt (cost 12); the policy is length, letters plus digits and a common-password check", "Opaque random session tokens in an httpOnly, SameSite=Lax cookie (Secure over HTTPS); only a SHA-256 hash of the token is stored; sessions last 12 hours by default", "Five failed sign-ins lock an account for five minutes; unknown e-mails take the same time as wrong passwords", "Password-reset links are single-use, valid 30 minutes, and end all sessions; the response never reveals whether an account exists"]} /></div>
          <div className="rounded-xl border border-ink-700/70 bg-ink-850/80 p-5"><h3 className="font-semibold text-white">Authorisation and abuse limits</h3><Bullets className="mt-3" tone="ok" items={["Four roles, checked on the server for every route, WebSocket token and assistant tool", "State-changing requests need a custom header, on top of SameSite cookies, against cross-site requests", "Rate limits per network address on sign-in, registration, password reset, demo launches, contact and feedback", "Audit log of sign-ins, role changes, simulations, containment records and model promotions"]} /></div>
          <div className="rounded-xl border border-ink-700/70 bg-ink-850/80 p-5"><h3 className="font-semibold text-white">Privacy</h3><Bullets className="mt-3" tone="ok" items={["Registered accounts store name, e-mail, a password hash and last sign-in time", "Contact messages store name, e-mail, organisation and text, with no automated reply", "Optional usage analytics use a random per-browser id: no cookie, no IP address and no user agent are stored", "These public pages load no third-party scripts, fonts or trackers"]} /></div>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Callout title="The platform never attacks anything">Simulation scenarios inject events into AEGISTWIN&apos;s own engine only. There are no network scans, exploit code or outbound probes, and the AI analyst is read-only and limited to defensive help.</Callout>
          <Callout tone="info" title="Guest demo and shared data">All guests share one analyst account on one simulated plant, so anything done there can be seen by other guests. Do not enter personal or confidential data.</Callout>
        </div>
      </Section>

      {/* ------------------------------------------------------------- limitations */}
      <Section id="limitations" eyebrow="Limitations" title="What this does not do, in plain words" tone="ops" lede="A demonstration is only as credible as its list of caveats. These apply to everything above." className="border-t border-ink-700/50 bg-ink-900/40">
        <Container className="max-w-4xl !px-0">
          <ol className="space-y-3">
            {LIMITATIONS.map((l, i) => (
              <li key={i} className="flex gap-4 rounded-xl border border-ink-700/70 bg-ink-850/80 p-4 text-sm leading-relaxed text-slate-400 [&_b]:text-slate-100">
                <span className="mt-0.5 font-mono text-xs text-amber-300" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span><span>{l}</span>
              </li>
            ))}
          </ol>
        </Container>
      </Section>
    </>
  );
}
