import { Check, FlaskConical } from "lucide-react";
import { Bullets } from "./blocks";

/** The central honesty panel: what is real in this product and what is simulated. */
export function SimVsReal() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="rounded-xl border border-emerald-400/25 bg-emerald-400/[0.04] p-5">
        <h3 className="flex items-center gap-2 text-base font-semibold text-white"><Check size={18} className="text-emerald-300" aria-hidden="true" />What is real</h3>
        <Bullets tone="ok" className="mt-3" items={[
          <>The <b className="text-white">software</b>: API, engine, correlation logic, access control, audit log and this interface all run for real.</>,
          <>The <b className="text-white">ML models</b>, trained for real on named public datasets (AI4I 2020, NASA C-MAPSS FD001, KDD Cup 99) and their <b className="text-white">measured metrics</b> on held-out data. Every number on this site comes from the API.</>,
          <>The <b className="text-white">correlation method</b>: explicit formulas and rules R1–R5 you can read, with no hidden scoring.</>,
          <>The <b className="text-white">security model</b>: hashed passwords, httpOnly sessions, role checks on the server, rate limits.</>,
        ]} />
      </div>
      <div className="rounded-xl border border-amber-400/25 bg-amber-400/[0.04] p-5">
        <h3 className="flex items-center gap-2 text-base font-semibold text-white"><FlaskConical size={18} className="text-amber-300" aria-hidden="true" />What is simulated</h3>
        <Bullets tone="ops" className="mt-3" items={[
          <>The <b className="text-white">plant</b>: machines, controllers, network and cloud assets are fictional.</>,
          <>The <b className="text-white">telemetry</b>: generated every second by a simulator; public-dataset records are replayed, not measured here.</>,
          <>The <b className="text-white">attacks and incidents</b>: scripted scenarios inside the platform. Nothing is scanned, exploited or sent to any other system.</>,
          <>The <b className="text-white">containment</b>: recorded as simulated steps only. There are no customers, deployments or production use.</>,
        ]} />
      </div>
    </div>
  );
}
