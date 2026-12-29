import { Database, Droplets, Factory, Utensils, Warehouse, Zap } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Bullets, Callout, Container, PageHero, Section } from "@/components/marketing/blocks";
import { LinkButton } from "@/components/ui";

export const metadata: Metadata = {
  title: "Industries",
  description: "The demo simulates a generic discrete-manufacturing plant. Where the same pattern of machine health plus cyber evidence applies, and what would have to change. No deployments are claimed.",
};

interface Ind { id: string; icon: ReactNode; name: string; fit: string; carries: string[]; changes: string[] }
const INDUSTRIES: Ind[] = [
  {
    id: "manufacturing", icon: <Factory size={20} />, name: "Discrete manufacturing", fit: "What the demo simulates",
    carries: ["CNC machining, a press, conveyors, welding / assembly / palletizing robots, a pump, a compressor, an oven and a packaging unit, controlled by three PLCs", "OT core switch, firewall, edge gateway, HMI workstation, historian and three cloud services", "Scripted faults and attacks written for this layout"],
    changes: ["The plant is fictional: a real site needs its own asset inventory and network topology in place of the simulated one", "Models must be retrained or re-baselined on authorised data from that site; the shipped ones are baselines trained on simulated data and public datasets", "Connectors to real controllers, historians and logs do not exist in this demo"],
  },
  {
    id: "energy", icon: <Zap size={20} />, name: "Energy and utilities", fit: "Pattern applies",
    carries: ["Rotating assets (pumps, compressors, fans) share the vibration, temperature and energy signatures the anomaly detector looks at", "Controller change plus abnormal process behaviour is the same cross-domain story", "The asset graph and correlation logic are topology-agnostic"],
    changes: ["Sensor schema and rated values per asset class; different failure modes and time scales", "Substation and grid protocols, safety systems and strict network segmentation need dedicated, passive data collection", "Regulatory and safety review of anything that touches the control network"],
  },
  {
    id: "water", icon: <Droplets size={20} />, name: "Water and wastewater", fit: "Pattern applies",
    carries: ["Pump stations and pressure lines resemble the simulated pump, compressor and pressure-loss scenario", "Many remote, thinly staffed sites make “is this a fault or a tampering?” a real question", "Cloud telemetry paths are already part of the simulated topology"],
    changes: ["Flow, level and quality sensors and process-specific degradation models; the demo has no hydraulic model", "Sites are geographically distributed and often connected over cellular or radio links, which changes topology and timing assumptions", "Remaining-useful-life models would need data for the actual equipment"],
  },
  {
    id: "food", icon: <Utensils size={20} />, name: "Food and beverage", fit: "Pattern applies",
    carries: ["Ovens, conveyors, packaging units and compressed air are all in the simulated plant", "Temperature excursions are a first-class signal in the anomaly features", "The start-up inhibit already exists, so a machine returning from idle or maintenance is not scored while it warms up"],
    changes: ["Recipe, batch and hygiene context (cleaning cycles, changeovers) must be modelled so planned changes are not flagged; the demo only handles a generic start-up inhibit", "Food-safety logging and traceability requirements are out of scope of the demo", "Cold-chain assets and sensors differ from the simulated ones"],
  },
  {
    id: "logistics", icon: <Warehouse size={20} />, name: "Logistics and warehousing", fit: "Pattern applies",
    carries: ["Conveyors, sorters and palletizing robots resemble the simulated conveyor lines and robot arms", "Material-flow dependencies between assets are already represented as links in the asset graph", "Controller and network evidence correlates with throughput-affecting faults the same way"],
    changes: ["Warehouse-management and order context; the demo has none", "Much higher event volume per site, which needs a streaming ingestion path the demo does not have", "Different fault signatures (belt slip, jams, sensor misreads) need their own models"],
  },
];

export default function IndustriesPage() {
  return (
    <>
      <PageHero eyebrow="Industries" title="One simulated plant, five places the pattern could apply"
        lede="The demo simulates a generic discrete-manufacturing plant. The idea it demonstrates, watching machine health and cyber evidence together on one asset graph, is not specific to it. This page says where it could carry over and what would have to change." />
      <Container className="pt-8">
        <Callout title="No deployment claims">
          AEGISTWIN has no customers, pilots or installations in any industry. Nothing here is a reference or a case study. The lists below are an engineering assessment of fit and effort, not results.
        </Callout>
      </Container>
      {INDUSTRIES.map((i, idx) => (
        <Section key={i.id} id={i.id} className={idx ? "border-t border-ink-700/50" : ""} eyebrow={i.fit} tone={idx === 0 ? "ops" : "brand"} title={i.name}>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-ink-700/70 bg-ink-850/80 p-5">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white"><span className="text-sky-300" aria-hidden="true">{i.icon}</span>{idx === 0 ? "What is simulated today" : "What carries over"}</h3>
              <Bullets tone="brand" items={i.carries} />
            </div>
            <div className="rounded-xl border border-amber-400/20 bg-ink-850/80 p-5">
              <h3 className="mb-3 text-sm font-semibold text-white">What would need to change</h3>
              <Bullets tone="ops" items={i.changes} />
            </div>
          </div>
        </Section>
      ))}
      <Section id="common" eyebrow="In every case" title="What any adaptation would need" className="border-t border-ink-700/50 bg-ink-900/40">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-ink-700/70 bg-ink-850/80 p-5"><h3 className="mb-2 flex items-center gap-2 font-semibold text-white"><Database size={16} className="text-sky-300" aria-hidden="true" />Data access</h3><p className="text-sm leading-relaxed text-slate-400">Authorised, read-only data collection from the site, agreed with operations and security. AEGISTWIN never scans or probes a network.</p></div>
          <div className="rounded-xl border border-ink-700/70 bg-ink-850/80 p-5"><h3 className="mb-2 font-semibold text-white">Local baselines</h3><p className="text-sm leading-relaxed text-slate-400">The anomaly and authentication detectors must learn what normal looks like on the target site. The model cards state this as a limitation.</p></div>
          <div className="rounded-xl border border-ink-700/70 bg-ink-850/80 p-5"><h3 className="mb-2 font-semibold text-white">Humans in the loop</h3><p className="text-sm leading-relaxed text-slate-400">Containment on a real control network affects safety and production. The platform only recommends; people with authority decide.</p></div>
        </div>
        <div className="mt-6"><LinkButton href="/technology#limitations" variant="secondary">Read the full limitations list</LinkButton></div>
      </Section>
    </>
  );
}
