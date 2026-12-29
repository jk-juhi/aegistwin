import { Activity, BarChart3, Bell, Bot, Boxes, Brain, Cloud, Cpu, FlaskConical, LayoutDashboard, Settings, ShieldAlert, Siren, Wrench } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Bullets, Callout, Container, IconCard, PageHero, Section } from "@/components/marketing/blocks";
import { StartDemoButton } from "@/components/marketing/StartDemoButton";
import { Badge, LinkButton } from "@/components/ui";

export const metadata: Metadata = {
  title: "Product",
  description: "The modules and screens of the AEGISTWIN demo app: dashboard, digital twin, machines, predictive maintenance, cybersecurity, cross-domain intelligence, incidents, simulation lab, AI analyst, cloud and model analytics.",
};

type Tone = "brand" | "ops" | "sec" | "ok";
interface Mod { icon: ReactNode; name: string; route: string; role: string; tone: Tone; what: string; points: ReactNode[] }

const GROUPS: { id: string; title: string; lede: string; tone: Tone; mods: Mod[] }[] = [
  {
    id: "operate", title: "Operate", tone: "ops", lede: "See the simulated plant and its machines as they run.",
    mods: [
      { icon: <LayoutDashboard size={18} />, name: "Dashboard", route: "/app/dashboard", role: "viewer and up", tone: "brand", what: "One-screen fleet overview.", points: ["Machines in alarm, lowest health, open incidents", "Live connection state and a “simulated data” badge on everything", "Where the guest demo lands after you start it"] },
      { icon: <Boxes size={18} />, name: "Digital Twin", route: "/app/digital-twin", role: "viewer and up", tone: "brand", what: "3D floor plan of the simulated plant.", points: ["Machines coloured by status and risk, fed by the live per-second stream", "Controllers, network and cloud assets shown with their links to the machines they control"] },
      { icon: <Cpu size={18} />, name: "Machines", route: "/app/machines", role: "viewer and up", tone: "ops", what: "List and per-machine detail.", points: ["Latest readings next to rated values", "Why the anomaly detector flags a machine: the sensors that deviate most", "Failure-risk contributors and maintenance history", "Shows “warming up” instead of a score for about 20 s after start-up"] },
      { icon: <Wrench size={18} />, name: "Predictive Maintenance", route: "/app/predictive-maintenance", role: "viewer and up; engineers write", tone: "ops", what: "Risk, priority and remaining useful life.", points: ["Failure risk with risk bands and top contributing features", "Maintenance priority ranking that weights asset criticality", "RUL replay for NASA C-MAPSS engines with prediction intervals", "Maintenance records (create and update needs engineer or admin)"] },
      { icon: <Cloud size={18} />, name: "Cloud", route: "/app/cloud", role: "viewer and up", tone: "brand", what: "Metrics of the simulated cloud services.", points: ["IoT hub, time-series database and inference service of the twin", "Where egress spikes from the cloud scenario become visible"] },
    ],
  },
  {
    id: "defend", title: "Defend", tone: "sec", lede: "Watch the OT / IT boundary and rehearse incidents safely.",
    mods: [
      { icon: <ShieldAlert size={18} />, name: "Cybersecurity", route: "/app/cybersecurity", role: "analyst and admin", tone: "sec", what: "Security operations view.", points: ["Event stream: logins, controller changes, network and cloud events", "Detection rules and MITRE ATT&CK mapping, labelled as a triage aid", "Acknowledge events; every event shows its origin (simulated or dataset replay)"] },
      { icon: <FlaskConical size={18} />, name: "Simulation Lab", route: "/app/simulation-lab", role: "engineer and up (security scenarios: analyst and admin)", tone: "sec", what: "Launch safe, scripted scenarios.", points: ["Operational faults, security attacks, a cross-domain story and an inconclusive one", "Each scenario lists the verdict a correct system should reach", "Scenarios only inject simulated telemetry and events inside AEGISTWIN: no scans, no external traffic"] },
    ],
  },
  {
    id: "decide", title: "Decide", tone: "brand", lede: "Turn evidence into an explained verdict and a safe next step.",
    mods: [
      { icon: <Brain size={18} />, name: "Cross-domain Intelligence", route: "/app/intelligence", role: "engineer and up", tone: "brand", what: "The correlation engine, open for inspection.", points: ["Evidence graph linking sensor anomalies, risk predictions and security events", "Per-edge weights split into time, topology, prior and confidence", "Operational score, security score, link strength, verdict rule and risk formula"] },
      { icon: <Siren size={18} />, name: "Incidents", route: "/app/incidents", role: "list: viewer and up; full report: engineer and up", tone: "sec", what: "Incident list and reports.", points: ["Verdict (operational issue, possible security incident, inconclusive) with the rule that produced it", "Timeline, evidence, hypotheses with evidence for and against, recommended safe actions, caveats", "Markdown report download; status changes and comments for analysts", "Containment can only be recorded as a simulated step"] },
      { icon: <Bot size={18} />, name: "AI Analyst", route: "/app/ai-analyst", role: "viewer and up", tone: "ok", what: "Ask questions about the plant in plain language.", points: ["Answers from read-only tools and platform documents, with citations", "Limited to what your role may see", "Uses a language model only if the server operator configured one; otherwise answers by rules and says so"] },
    ],
  },
  {
    id: "trust", title: "Trust and administer", tone: "ok", lede: "Check the models and manage the deployment.",
    mods: [
      { icon: <BarChart3 size={18} />, name: "Analytics & Models", route: "/app/analytics", role: "viewer and up; model detail: engineer and up", tone: "ok", what: "Model cards, monitoring and platform measurements.", points: ["Active model versions, evaluation metrics and limitations", "Data-drift monitoring and inference latency measured in this deployment", "Admins can promote, roll back and retrain through a gated, audited process"] },
      { icon: <Bell size={18} />, name: "Notifications", route: "/app/notifications", role: "everyone signed in", tone: "brand", what: "In-app alerts for new incidents and events.", points: ["Security-flavoured notifications are hidden from roles without security access"] },
      { icon: <Settings size={18} />, name: "Settings", route: "/app/settings", role: "everyone signed in", tone: "brand", what: "Profile and password.", points: ["The shared guest profile is read-only", "Admins also manage users, the audit log and the contact inbox"] },
    ],
  },
];

function ModuleCard({ m }: { m: Mod }) {
  return (
    <IconCard icon={m.icon} tone={m.tone} title={m.name} className="flex h-full flex-col">
      <p className="text-slate-300">{m.what}</p>
      <Bullets tone={m.tone === "ops" ? "ops" : m.tone === "sec" ? "sec" : m.tone === "ok" ? "ok" : "brand"} items={m.points} className="mt-2 !text-slate-400" />
      <div className="!mt-auto flex flex-wrap items-center gap-2 pt-3">
        <code className="rounded bg-ink-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-400">{m.route}</code>
        <Badge tone="slate">{m.role}</Badge>
      </div>
    </IconCard>
  );
}

export default function ProductPage() {
  return (
    <>
      <PageHero eyebrow="Product" title="One app for machine health, cyber risk and the link between them"
        lede="AEGISTWIN is a web app with a digital twin at its centre. Below is what each module does, who can open it and what it shows. Every number in it is simulated or replayed from public datasets, and the interface says so on every screen."
        actions={<><StartDemoButton /><LinkButton href="/documentation" variant="secondary">Read the documentation</LinkButton></>} />
      <Container className="pt-6">
        <ul className="flex flex-wrap gap-2 text-sm" aria-label="Jump to a group">
          {GROUPS.map((g) => <li key={g.id}><a href={`#${g.id}`} className="inline-block rounded-full border border-ink-600 px-3 py-1 text-slate-300 hover:bg-ink-800 hover:text-white">{g.title}</a></li>)}
        </ul>
      </Container>
      {GROUPS.map((g, i) => (
        <Section key={g.id} id={g.id} eyebrow={`Module group ${i + 1}`} title={g.title} lede={g.lede} tone={g.tone} className={i ? "border-t border-ink-700/50" : ""}>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{g.mods.map((m) => <ModuleCard key={m.name} m={m} />)}</div>
        </Section>
      ))}
      <Section id="across" eyebrow="On every screen" title="Built-in honesty features" className="border-t border-ink-700/50 bg-ink-900/40">
        <div className="grid gap-4 md:grid-cols-3">
          <IconCard icon={<Activity size={18} />} tone="ops" title="Simulated data badge">A permanent “simulated data” label in the app header and a footnote in the sidebar. Replayed public-dataset records carry their origin.</IconCard>
          <IconCard icon={<Brain size={18} />} tone="sec" title="Evidence, not oracles">Scores come with the formula, the contributing signals and the rule that fired. Risk and verdict strength are labelled as heuristic evidence strengths, not probabilities.</IconCard>
          <IconCard icon={<ShieldAlert size={18} />} tone="ok" title="Graceful limits">When your role cannot open something, the page says so instead of failing. When a model has no data yet, it shows an empty state instead of a made-up value.</IconCard>
        </div>
        <Callout className="mt-6" title="Role-dependent navigation">The sidebar only lists modules your role can open, and the API enforces the same permissions. The guest demo is an analyst, so it sees everything except administration. See the <a href="/documentation#roles" className="underline">permission matrix</a>.</Callout>
      </Section>
    </>
  );
}
