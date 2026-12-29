import type { Metadata } from "next";
import { Bullets, Callout, CodeBlock, Container, DataTable, Mono, PageHero } from "@/components/marketing/blocks";
import { LIMITATIONS, VERDICT_RULES } from "@/components/marketing/content";
import { PermissionMatrix, RoleCards } from "@/components/marketing/Roles";
import { Badge, LinkButton } from "@/components/ui";

export const metadata: Metadata = {
  title: "Documentation",
  description: "AEGISTWIN documentation hub: getting started, concept guides (health index, alarm rule, failure risk, remaining useful life, verdict rules R1 to R5), role and permission matrix, API overview, security notes and limitations.",
};

const TOC: { id: string; label: string; sub?: { id: string; label: string }[] }[] = [
  { id: "getting-started", label: "Getting started" },
  { id: "concepts", label: "Concept guides", sub: [{ id: "health-index", label: "Health index" }, { id: "alarm-rule", label: "Alarm rule" }, { id: "failure-risk", label: "Failure risk" }, { id: "rul", label: "Remaining useful life" }, { id: "verdicts", label: "Verdict rules R1–R5" }] },
  { id: "roles", label: "Roles and permissions" },
  { id: "api", label: "API overview" },
  { id: "security", label: "Security notes" },
  { id: "limitations", label: "Limitations" },
];

function H2({ id, children }: { id: string; children: React.ReactNode }) {
  return <h2 id={id} className="scroll-mt-24 border-b border-ink-700/60 pb-2 text-2xl font-semibold tracking-tight text-white">{children}</h2>;
}
function H3({ id, children }: { id?: string; children: React.ReactNode }) {
  return <h3 id={id} className="scroll-mt-24 text-lg font-semibold text-white">{children}</h3>;
}
const P = ({ children }: { children: React.ReactNode }) => <p className="leading-relaxed text-slate-300">{children}</p>;

export default function DocumentationPage() {
  return (
    <>
      <PageHero eyebrow="Documentation" title="Documentation hub"
        lede="Short, checkable guides to how AEGISTWIN works. Values described as defaults are the settings of this deployment, and the server is the source of truth for permissions and rules."
        actions={<><LinkButton href="/demo">Explore Live Demo</LinkButton><a href="/api/docs" target="_blank" rel="noreferrer noopener" className="inline-flex items-center justify-center gap-2 rounded-lg border border-ink-600 bg-ink-800 px-4 py-2 text-sm font-medium text-slate-100 transition hover:bg-ink-700">OpenAPI reference (new tab)</a></>} />
      <Container className="grid gap-10 py-10 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <nav aria-label="On this page" className="rounded-xl border border-ink-700/70 bg-ink-850/60 p-4 text-sm">
            <ul className="space-y-1.5">
              {TOC.map((t) => (
                <li key={t.id}>
                  <a href={`#${t.id}`} className="block text-slate-300 hover:text-white">{t.label}</a>
                  {t.sub && <ul className="mt-1.5 space-y-1 border-l border-ink-700 pl-3">{t.sub.map((s) => <li key={s.id}><a href={`#${s.id}`} className="block text-xs text-slate-400 hover:text-white">{s.label}</a></li>)}</ul>}
                </li>
              ))}
            </ul>
          </nav>
        </aside>

        <div className="min-w-0 space-y-14">
          {/* ------------------------------------------------------------ getting started */}
          <section aria-labelledby="getting-started" className="space-y-4">
            <H2 id="getting-started">Getting started</H2>
            <P>There are three ways in. All of them show the same simulated plant; they differ in what you may see and do.</P>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="rounded-xl border border-ink-700/70 bg-ink-850/80 p-4"><h3 className="font-semibold text-white">1. Guest demo</h3><p className="mt-1.5 text-sm text-slate-400">Press <i>Start guest demo</i> on <a href="/demo" className="text-brand-300 underline">/demo</a> or the sign-in page. Analyst role, no password, shared account.</p></div>
              <div className="rounded-xl border border-ink-700/70 bg-ink-850/80 p-4"><h3 className="font-semibold text-white">2. Register</h3><p className="mt-1.5 text-sm text-slate-400">Create an account on <a href="/register" className="text-brand-300 underline">/register</a>. You become a <b className="text-slate-200">viewer</b>: operational views and incident summaries only.</p></div>
              <div className="rounded-xl border border-ink-700/70 bg-ink-850/80 p-4"><h3 className="font-semibold text-white">3. Role upgrade</h3><p className="mt-1.5 text-sm text-slate-400">An administrator can promote an account to engineer, analyst or admin. There is no self-service upgrade.</p></div>
            </div>
            <H3>First five minutes</H3>
            <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-300 marker:text-slate-500">
              <li>Start the guest demo and read the dashboard. The “simulated data” badge in the top bar is there on purpose.</li>
              <li>Open <b>Machines</b>, pick one that is running, and compare its readings to the rated values. A machine that just started shows “warming up” instead of a score.</li>
              <li>Open <b>Simulation Lab</b> and launch <i>Bearing degradation</i>; watch the anomaly score, then the alarm, then the incident.</li>
              <li>Launch <i>Unauthorised PLC change + abnormal machine behaviour</i> and compare the incident report. The full walkthrough is on the <a href="/demo#scenario" className="text-brand-300 underline">demo page</a>.</li>
              <li>Ask the <b>AI Analyst</b> something specific, for example which machine has the lowest health and why.</li>
            </ol>
            <Callout tone="info" title="Password reset needs e-mail">If the server has no e-mail configured (as in the demo), reset links are written to the server log for the operator instead of being sent.</Callout>
          </section>

          {/* ------------------------------------------------------------ concepts */}
          <section aria-labelledby="concepts" className="space-y-10">
            <div className="space-y-2"><H2 id="concepts">Concept guides</H2><P>The scores in the app are formulas and rules, not black boxes. This is how each one is built.</P></div>

            <div className="space-y-3">
              <H3 id="health-index">Health index</H3>
              <P>A 0–100 number per asset where 100 is healthy. It is arithmetic over model outputs, not another model.</P>
              <CodeBlock label="Machines with telemetry">{`health = 100 − 45·A − 40·R − 30·S      (clamped to 0–100)
A = anomaly score if ≥ 0.5, otherwise 0.3 × anomaly score
R = failure risk (0–1)
S = security level (0–1): recent severity of security events on the asset, falling linearly to 0 over 180 s`}</CodeBlock>
              <P>Assets without telemetry (controllers, switches, servers) use <Mono>100 − 60·S</Mono>. In the interface 80 and above counts as good, 55 to 80 as degraded and below 55 as poor; colour is always paired with the number.</P>
            </div>

            <div className="space-y-3">
              <H3 id="alarm-rule">Alarm rule</H3>
              <P>The anomaly detector (a one-class SVM trained on simulated healthy telemetry) scores each running machine once per second between 0 and 1. A single high score is not an alarm.</P>
              <Bullets tone="ops" items={[
                <>A decision is <b className="text-white">anomalous</b> when its score is ≥ the cut (default <Mono>0.8</Mono>).</>,
                <>An alarm <b className="text-white">starts</b> when at least K of the last N decisions are anomalous (default <Mono>K = 8</Mono>, <Mono>N = 12</Mono>) and <b className="text-white">ends</b> when none of the last N is.</>,
                <>For 20 s after a machine returns to running (start-up, end of maintenance) it is <b className="text-white">not scored</b> and shows “warming up”: thermal state is still settling and would look like a fault.</>,
                <>Only episodes that meet this rule feed the correlation engine as evidence.</>,
              ]} />
              <P>These defaults were chosen from a measured trade-off on simulated healthy and faulty runs: stricter rules cut false-alarm episodes per machine-hour at the cost of later detection. The table is in the repository at <Mono>data/reports/alarm_rule_tuning.md</Mono>. Mild faults can still be detected late or missed.</P>
            </div>

            <div className="space-y-3">
              <H3 id="failure-risk">Failure risk and maintenance priority</H3>
              <P>Failure risk is the probability output of a gradient-boosting classifier trained on AI4I 2020, applied to the simulated telemetry. Bands (low, medium, high) use thresholds stored with the model artifact. The “top contributors” are local attributions by occlusion: how much the risk falls when one feature is replaced by its training median.</P>
              <CodeBlock label="Maintenance priority on the predictive-maintenance page">{`priority = (0.6 × failure risk + 0.4 × anomaly score) × (0.7 + 0.06 × asset criticality)`}</CodeBlock>
              <Callout title="Read it as a demonstration">AI4I is synthetic and its failure labels follow explicit rules, so the model learned those rules. Applying it to the simulated factory is a domain gap. Metrics are on <a href="/technology#models" className="underline">the technology page</a>, from the API.</Callout>
            </div>

            <div className="space-y-3">
              <H3 id="rul">Remaining useful life (RUL)</H3>
              <P>Estimated for the NASA C-MAPSS FD001 test engines, replayed as simulated run-to-failure data, not for the factory machines. The model is gradient-boosted trees on causal rolling-window features. It reports a point estimate and a conformal prediction interval; the measured coverage on the test set is shown on its model card next to the nominal level. The target is clipped at 125 cycles, as is standard for C-MAPSS.</P>
            </div>

            <div className="space-y-3">
              <H3 id="verdicts">Verdict rules R1–R5</H3>
              <P>The correlation engine turns the operational score (op), security score (sec) and cross-domain link strength (link) into one of three verdicts through five ordered rules. The first matching rule wins.</P>
              <DataTable caption="Verdict rules" head={["Rule", "Condition", "Verdict", "Meaning"]} rows={VERDICT_RULES.map((r) => [<span key="i" className="font-mono text-brand-300">{r.id}</span>, <span key="w" className="font-mono text-xs">{r.when}</span>, <Badge key="v" tone={r.tone === "sec" ? "sec" : r.tone === "ops" ? "ops" : "slate"}>{r.verdict.replace(/_/g, " ")}</Badge>, r.meaning])} />
              <P>Risk (0–100) and verdict strength are heuristic evidence strengths, not probabilities. The full method, with formulas and priors, is on <a href="/technology#correlation" className="text-brand-300 underline">the technology page</a>. Correlation is not causation.</P>
            </div>
          </section>

          {/* ------------------------------------------------------------ roles */}
          <section aria-labelledby="roles" className="space-y-4">
            <H2 id="roles">Roles and permissions</H2>
            <P>Four roles, each a fixed set of permissions. The same matrix is enforced by the API, the WebSocket and the AI analyst&apos;s tools; the interface merely hides what you cannot use. A request without the permission receives HTTP 403 and the page shows a “your role cannot view this” message.</P>
            <RoleCards />
            <PermissionMatrix />
          </section>

          {/* ------------------------------------------------------------ api */}
          <section aria-labelledby="api" className="space-y-4">
            <H2 id="api">API overview</H2>
            <P>The backend is a JSON REST API plus one WebSocket. This deployment serves interactive OpenAPI documentation at <a href="/api/docs" target="_blank" rel="noreferrer noopener" className="text-brand-300 underline">/api/docs</a> (Swagger UI, which loads its script from a CDN) and the schema at <a href="/api/openapi.json" target="_blank" rel="noreferrer noopener" className="text-brand-300 underline">/api/openapi.json</a>. Other deployments may switch these off.</P>
            <DataTable caption="API groups" head={["Prefix", "What it serves", "Needs"]} rows={[
              [<Mono key="a">/api/public/*</Mono>, "Model cards with metrics and limitations, datasets and licences, data-quality reports, engine status", "nothing"],
              [<Mono key="b">/api/auth/*</Mono>, "Register, sign in, guest demo, sign out, current user, password change, forgot / reset password, WebSocket token", "varies"],
              [<Mono key="c">/api/contact, /api/feedback</Mono>, "Contact and feedback messages (rate-limited)", "nothing"],
              [<Mono key="d">/api/assets, /api/topology, /api/predictive-maintenance, /api/rul/*, /api/cloud/metrics</Mono>, "Assets, telemetry, predictions, RUL replay, cloud metrics", "read:ops"],
              [<Mono key="e">/api/security/*</Mono>, "Security events, rules, MITRE view, acknowledge", "read:security"],
              [<Mono key="f">/api/intelligence/*</Mono>, "Live and historical correlation results", "read:incidents"],
              [<Mono key="g">/api/incidents/*</Mono>, "Incident list, report, status, comments, simulated containment, Markdown report", "read:incident_summary / read:incidents / write:incidents"],
              [<Mono key="h">/api/simulation/*</Mono>, "Scenario list, runs, stop", "simulate:*"],
              [<Mono key="i">/api/models/*</Mono>, "Registry, evaluation, monitoring; promote, rollback, retrain", "read:models / admin:models"],
              [<Mono key="j">/api/analytics/*, /api/audit, /api/users</Mono>, "Platform measurements, audit log, user administration", "read:ops / read:audit / admin:users"],
              [<Mono key="k">/ws</Mono>, "Per-second telemetry frames and live events", "short-lived token from /api/auth/ws-token"],
            ]} />
            <H3>Conventions</H3>
            <Bullets tone="brand" items={[
              <>Authentication is an httpOnly session cookie set by sign-in; the browser sends it automatically on same-origin calls.</>,
              <>Every request other than GET must carry the header <Mono>X-Requested-With: aegistwin</Mono>, otherwise the API answers 403.</>,
              <>Errors are JSON with a <Mono>detail</Mono> field. Rate limits answer 429 with a <Mono>Retry-After</Mono> header; a missing permission answers 403, no session 401.</>,
            ]} />
            <CodeBlock label="Example: read the public model cards, then start a guest session">{`curl -s https://<host>/api/public/transparency

curl -s -c jar.txt -H 'X-Requested-With: aegistwin' -X POST https://<host>/api/auth/demo
curl -s -b jar.txt https://<host>/api/assets`}</CodeBlock>
          </section>

          {/* ------------------------------------------------------------ security */}
          <section aria-labelledby="security" className="space-y-4">
            <H2 id="security">Security notes</H2>
            <Bullets tone="ok" items={[
              <><b className="text-white">Passwords</b> need at least 10 characters, letters and digits, and must not be a common password. They are hashed with bcrypt (cost 12). bcrypt only uses the first 72 bytes of a password.</>,
              <><b className="text-white">Sessions</b> are random tokens in an httpOnly, SameSite=Lax cookie; the server stores only a hash. Password reset and a password change end other sessions.</>,
              <><b className="text-white">Lockout and limits</b>: five failed sign-ins lock the account for five minutes. Rate limits apply per network address. The limiter is per process; a multi-replica deployment would back it with a shared store or the edge.</>,
              <><b className="text-white">Defensive only.</b> The platform never scans, probes or attacks anything, and simulated containment changes no real device, firewall or account.</>,
              <><b className="text-white">Do not reuse passwords</b> here. This is a demonstration deployment; it has had no independent security assessment.</>,
            ]} />
          </section>

          {/* ------------------------------------------------------------ limitations */}
          <section aria-labelledby="limitations" className="space-y-4">
            <H2 id="limitations">Limitations</H2>
            <ol className="space-y-2.5">
              {LIMITATIONS.map((l, i) => <li key={i} className="flex gap-3 text-sm leading-relaxed text-slate-400 [&_b]:text-slate-100"><span className="mt-0.5 font-mono text-xs text-amber-300" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span><span>{l}</span></li>)}
            </ol>
          </section>
        </div>
      </Container>
    </>
  );
}
