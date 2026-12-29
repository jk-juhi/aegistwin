"use client";
import { ArrowRight, Compass, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { focusables } from "@/components/overlay/Dialog";
import { btnClass } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/format";
import { trackUsage } from "@/lib/usage";

// Contract: start the tour from anywhere with window.dispatchEvent(new CustomEvent("aegis:start-tour")).
// Anchors are the `data-tour` attributes in src/app/app/layout.tsx. A step is only shown if its anchor exists (= the user's role may see that page) and is visible.

const FLAG = "aegis.tour.v1"; // localStorage: "offered" | "done" | "skipped"
const OFFER_DELAY_MS = 1600;

interface Step {
  anchor?: string;
  title: string;
  body: string;
}

const STEPS: Step[] = [
  { anchor: "nav-dashboard", title: "Dashboard", body: "A live overview of the simulated factory: machine status, open incidents and the latest alarms. All values are simulated or replayed from public datasets." },
  { anchor: "nav-twin", title: "Digital Twin", body: "A 3D view of the simulated plant and its network. Select an asset to inspect its readings and status." },
  { anchor: "nav-machines", title: "Machines", body: "Per-machine telemetry, health index and history for the simulated machines and robots." },
  { anchor: "nav-pdm", title: "Predictive Maintenance", body: "Failure-risk and remaining-useful-life estimates from models trained on public datasets (AI4I 2020, NASA C-MAPSS). They are heuristic estimates, not guarantees." },
  { anchor: "nav-security", title: "Cybersecurity", body: "Simulated network and login events, with detections mapped to MITRE ATT&CK. It is defensive monitoring only: nothing is scanned or attacked." },
  { anchor: "nav-intel", title: "Cross-domain Intelligence", body: "Puts machine anomalies and security events side by side. The evidence is consistent with a verdict, it does not prove a cause." },
  { anchor: "nav-incidents", title: "Incidents", body: "Cases opened by the correlation engine, with evidence, hypotheses and recommended safe actions. Containment actions are simulated." },
  { anchor: "nav-lab", title: "Simulation Lab", body: "Start scripted scenarios (for example an unauthorised PLC change) inside the simulation and watch detection and correlation react. Nothing real is touched." },
  { anchor: "nav-analyst", title: "AI Analyst", body: "Ask questions about plant status and incidents. It is read-only, cites its sources and tells you whether an LLM or the built-in rules-based analyst answered." },
  { anchor: "nav-cloud", title: "Cloud", body: "Metrics of the simulated cloud-side services, such as ingest rate and API error rate." },
  { anchor: "nav-analytics", title: "Analytics & Models", body: "Model evaluations with their stated limitations, plus platform performance figures measured by this deployment." },
  { anchor: "nav-settings", title: "Settings", body: "Your profile, password and role, and what this simulated environment is. Administrators also manage users and read the audit log." },
  { anchor: "live-chip", title: "Live connection", body: "Shows whether the live telemetry stream (about one frame per second) is connected. If it says Offline, the pages show the last data they received." },
];

function visibleAnchor(name: string): HTMLElement | null {
  const el = document.querySelector<HTMLElement>(`[data-tour="${name}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return null; // display:none (e.g. the live chip below the sm breakpoint)
  if (r.right <= 0 || r.left >= window.innerWidth) return null; // off-canvas (mobile sidebar closed)
  const cs = getComputedStyle(el);
  if (cs.visibility === "hidden" || cs.display === "none") return null;
  return el;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function Tour() {
  const { can } = useAuth();
  const pathname = usePathname();
  const [offer, setOffer] = useState(false);
  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState<Step[]>([]);
  const [idx, setIdx] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [pos, setPos] = useState<{ top?: number; left?: number; right?: number; bottom?: number; width?: number } | null>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const openedMenu = useRef(false);
  const startingRef = useRef(false);
  const runningRef = useRef(false);
  const startPath = useRef(pathname);

  const mark = (v: "offered" | "done" | "skipped") => {
    try {
      window.localStorage.setItem(FLAG, v);
    } catch {
      /* storage blocked: the offer may reappear, which is harmless */
    }
  };

  // ---- first-visit offer (non-blocking, once) ---------------------------------------------------------------------------------------------
  useEffect(() => {
    let seen: string | null = null;
    try {
      seen = window.localStorage.getItem(FLAG);
    } catch {
      return; // cannot remember the answer, so do not nag
    }
    if (seen) return;
    const t = setTimeout(() => {
      if (runningRef.current) return;
      mark("offered");
      setOffer(true);
    }, OFFER_DELAY_MS);
    return () => clearTimeout(t);
  }, []);

  // ---- start / end -------------------------------------------------------------------------------------------------------------------------
  const end = useCallback((how: "done" | "skipped", restoreFocus = true) => {
    runningRef.current = false;
    setRunning(false);
    setBox(null);
    setPos(null);
    mark(how);
    if (openedMenu.current) {
      document.querySelector<HTMLElement>('aside[aria-label="Main navigation"] button[aria-label="Close menu"]')?.click();
      openedMenu.current = false;
    }
    if (restoreFocus) {
      const target = returnFocus.current && document.contains(returnFocus.current) ? returnFocus.current : document.getElementById("main");
      if (target) {
        if (!target.hasAttribute("tabindex") && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) target.setAttribute("tabindex", "-1");
        target.focus({ preventScroll: true });
      }
    }
  }, []);

  const start = useCallback(async () => {
    if (runningRef.current || startingRef.current) return;
    startingRef.current = true;
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOffer(false);
    // Small screens: the sidebar is off-canvas. Open it through the layout's own menu button so its anchors can be shown; closed again when the tour ends.
    if (window.innerWidth < 1024 && !visibleAnchor("nav-dashboard")) {
      const btn = document.querySelector<HTMLElement>('button[aria-label="Open menu"]');
      if (btn && btn.getBoundingClientRect().width > 0) {
        btn.click();
        openedMenu.current = true;
        await sleep(380);
      }
    }
    const list: Step[] = STEPS.filter((s) => s.anchor && visibleAnchor(s.anchor));
    list.push({ title: "Try the demo flow", body: "" }); // final step, no anchor
    runningRef.current = true;
    startPath.current = window.location.pathname;
    mark("done"); // a started tour never triggers the first-visit offer again, even if it is abandoned
    setSteps(list);
    setIdx(0);
    setRunning(true);
    startingRef.current = false;
    trackUsage("tour_started", window.location.pathname);
  }, []);

  useEffect(() => {
    const h = () => void start();
    window.addEventListener("aegis:start-tour", h);
    return () => window.removeEventListener("aegis:start-tour", h);
  }, [start]);

  // navigating away (e.g. via a link in the last step) ends the tour
  useEffect(() => {
    if (runningRef.current && pathname !== startPath.current) end("done", false);
  }, [pathname, end]);

  const step = running ? steps[idx] : undefined;
  const last = running && idx === steps.length - 1;

  // ---- keep the spotlight on the current anchor -------------------------------------------------------------------------------------------
  useEffect(() => {
    if (!running || !step) return;
    if (!step.anchor) {
      setBox(null);
      return;
    }
    const el = document.querySelector<HTMLElement>(`[data-tour="${step.anchor}"]`);
    if (!el) {
      setBox(null);
      return;
    }
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
    const pad = 5;
    const measure = () => {
      const r = el.getBoundingClientRect();
      const next = { top: r.top - pad, left: r.left - pad, width: r.width + pad * 2, height: r.height + pad * 2 };
      setBox((b) => (b && b.top === next.top && b.left === next.left && b.width === next.width && b.height === next.height ? b : next));
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    const iv = setInterval(measure, 300);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
      clearInterval(iv);
    };
  }, [running, step]);

  // ---- popover placement ----------------------------------------------------------------------------------------------------------------
  useLayoutEffect(() => {
    if (!running) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const h = popRef.current?.offsetHeight ?? 220;
    const small = vw < 640;
    const W = Math.min(340, vw - 24);
    if (small) {
      setPos({ left: 12, right: 12, bottom: 12 });
      return;
    }
    if (!box) {
      setPos({ top: Math.max(12, (vh - h) / 2), left: (vw - W) / 2, width: W });
      return;
    }
    const gap = 14;
    if (box.left + box.width + gap + W + 12 <= vw) setPos({ left: box.left + box.width + gap, top: clamp(box.top + box.height / 2 - h / 2, 12, Math.max(12, vh - h - 12)), width: W });
    else if (box.top + box.height + gap + h + 12 <= vh) setPos({ left: clamp(box.left + box.width / 2 - W / 2, 12, vw - W - 12), top: box.top + box.height + gap, width: W });
    else if (box.top - gap - h >= 12) setPos({ left: clamp(box.left + box.width / 2 - W / 2, 12, vw - W - 12), top: box.top - gap - h, width: W });
    else setPos({ top: Math.max(12, (vh - h) / 2), left: (vw - W) / 2, width: W });
  }, [running, box, idx]);

  // ---- focus: into the popover on start, kept inside on every step; Esc closes; arrows step ----------------------------------------------
  useEffect(() => {
    if (!running) return;
    nextRef.current?.focus({ preventScroll: true });
  }, [running]);
  useEffect(() => {
    if (running && popRef.current && !popRef.current.contains(document.activeElement)) nextRef.current?.focus({ preventScroll: true });
  }, [idx, running]);
  useEffect(() => {
    if (!running) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        end("skipped");
      } else if (e.key === "Tab") {
        const items = focusables(popRef.current);
        if (!items.length) return;
        const i = items.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey && i <= 0) {
          e.preventDefault();
          items[items.length - 1].focus();
        } else if (!e.shiftKey && (i === items.length - 1 || i === -1)) {
          e.preventDefault();
          items[0].focus();
        }
      } else if (e.key === "ArrowRight") setIdx((n) => Math.min(n + 1, steps.length - 1));
      else if (e.key === "ArrowLeft") setIdx((n) => Math.max(n - 1, 0));
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [running, end, steps.length]);

  const finish = (restoreFocus = true) => {
    trackUsage("tour_completed", window.location.pathname);
    end("done", restoreFocus);
  };

  // ---- render ----------------------------------------------------------------------------------------------------------------------------------
  const offerUi = offer && !running && (
    <div role="region" aria-label="Product tour offer" onKeyDown={(e) => e.key === "Escape" && setOffer(false)} className="fixed bottom-4 right-4 z-[70] w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-ink-600 bg-ink-850 p-4 shadow-2xl shadow-black/60">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 rounded-lg bg-brand-500/15 p-2 text-brand-300"><Compass size={18} aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-white">Take a 1-minute tour?</p>
          <p className="mt-0.5 text-xs text-slate-400">A quick look at what each part of AEGISTWIN does. Everything you will see is simulated.</p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => void start()} className={btnClass("primary", "sm")}>
              Start tour
            </button>
            <button type="button" onClick={() => setOffer(false)} className={btnClass("ghost", "sm")}>
              Not now
            </button>
          </div>
        </div>
        <button type="button" onClick={() => setOffer(false)} aria-label="Dismiss tour offer" className="-mr-1 -mt-1 rounded p-1 text-slate-400 hover:bg-ink-800 hover:text-white">
          <X size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );

  const tourUi =
    running && step ? (
      <div className="fixed inset-0 z-[90]">
        {/* swallows clicks so the page behind cannot be operated while the tour is open */}
        <div className="absolute inset-0" aria-hidden="true" />
        {box ? (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed rounded-xl transition-all duration-150 motion-reduce:transition-none"
            style={{ top: box.top, left: box.left, width: box.width, height: box.height, boxShadow: "0 0 0 2px #38bdf8, 0 0 0 9999px rgba(3, 7, 14, 0.74)" }}
          />
        ) : (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-ink-950/75" />
        )}
        <div
          ref={popRef}
          role="dialog"
          aria-modal="true"
          aria-label="Guided tour"
          className={cn("fixed rounded-xl border border-ink-600 bg-ink-850 p-4 shadow-2xl shadow-black/70", !pos && "opacity-0")}
          style={pos ?? { top: 0, left: 0, width: 340 }}
        >
          <div aria-live="polite" aria-atomic="true">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-300">
              Step {idx + 1} of {steps.length}
            </p>
            <h2 className="mt-1 text-base font-semibold text-white">{step.title}</h2>
            {last ? <DemoFlow canLab={can("simulate:security") || can("simulate:operational")} onNavigate={() => finish(false)} /> : <p className="mt-1.5 text-sm leading-relaxed text-slate-300">{step.body}</p>}
          </div>
          <div className="mt-4 flex items-center justify-between gap-2">
            <button type="button" onClick={() => end("skipped")} className="rounded px-1 py-1 text-xs text-slate-400 underline-offset-2 hover:text-white hover:underline">
              Skip tour
            </button>
            <div className="flex gap-2">
              <button type="button" onClick={() => setIdx((n) => Math.max(0, n - 1))} aria-disabled={idx === 0} className={btnClass("secondary", "sm", idx === 0 ? "opacity-50" : undefined)}>
                Back
              </button>
              <button ref={nextRef} type="button" onClick={() => (last ? finish() : setIdx((n) => n + 1))} className={btnClass("primary", "sm")}>
                {last ? "Finish" : "Next"}
              </button>
            </div>
          </div>
        </div>
      </div>
    ) : null;

  if (typeof document === "undefined") return null;
  return createPortal(
    <>
      {offerUi}
      {tourUi}
    </>,
    document.body,
  );
}

function DemoFlow({ canLab, onNavigate }: { canLab: boolean; onNavigate: () => void }) {
  return (
    <div className="mt-1.5 text-sm leading-relaxed text-slate-300">
      <p>The quickest way to see the whole product work, entirely inside the simulation:</p>
      <ol className="mt-2 list-decimal space-y-1 pl-5">
        {canLab ? <li><b className="text-white">Simulation Lab</b>: run “Unauthorised PLC change”.</li> : <li className="text-slate-400">Simulation Lab (not available to your role).</li>}
        <li><b className="text-white">Incidents</b>: open the case it creates.</li>
        <li><b className="text-white">AI Analyst</b>: ask it to explain the incident.</li>
      </ol>
      <div className="mt-3 flex flex-wrap gap-2">
        {canLab && (
          <Link href="/app/simulation-lab" onClick={onNavigate} className={btnClass("primary", "sm")}>
            Open Simulation Lab <ArrowRight size={13} aria-hidden="true" />
          </Link>
        )}
        <Link href="/app/ai-analyst" onClick={onNavigate} className={btnClass(canLab ? "secondary" : "primary", "sm")}>
          Open AI Analyst {!canLab && <ArrowRight size={13} aria-hidden="true" />}
        </Link>
      </div>
    </div>
  );
}
