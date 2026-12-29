"use client";
import { AlertTriangle, Info, ShieldCheck } from "lucide-react";
import type { ChatResponse, AssistantStatus } from "./types";

/** Always-visible statement of who is answering. Rules mode gets an amber banner with the API's notice/fallback text; LLM mode states where the text goes. */
export function ModeBanner({ status, last }: { status: AssistantStatus | null; last: ChatResponse | null }) {
  // The latest answer is the ground truth for "who just answered" (an LLM-configured deployment can still fall back for a single answer).
  const mode = last?.mode ?? status?.mode;
  if (!mode) return null;
  if (mode === "rules") {
    const why = last?.notice ?? status?.reason ?? null;
    // Only claim "nothing was sent" when the LLM was never called (no key / budget used up); after a provider error the question may already have gone out.
    const noExternal = last ? last.fallback_reason === "no_api_key" || last.fallback_reason === "budget_exhausted" : true;
    return (
      <div role="note" className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-3 text-sm text-amber-100">
        <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-300" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-medium text-amber-200">You are talking to a rules-based analyst, not an LLM.</p>
          {why && <p className="text-amber-100/90">{why}</p>}
          <details className="text-xs text-amber-100/80">
            <summary className="cursor-pointer text-amber-200/90 hover:text-amber-100">What does that mean?</summary>
            <p className="mt-1">
              It matches your question to a fixed set of topics (plant status, assets, incidents, security events, models, documentation) and fills in templates from live simulated data and a documentation search. It does not understand
              free-form language, so unusual phrasing may not match anything. {noExternal && "Nothing you type is sent to an external AI provider."}
            </p>
          </details>
        </div>
      </div>
    );
  }
  return (
    <div role="note" className="flex items-start gap-2.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-3 text-sm text-sky-100">
      <Info size={16} className="mt-0.5 shrink-0 text-sky-300" aria-hidden="true" />
      <div className="space-y-1">
        <p className="font-medium text-sky-200">LLM mode{(last?.model ?? status?.model) ? `: ${last?.model ?? status?.model}` : ""}. Answers are written by a language model and can be wrong; check the cited sources.</p>
        {(last?.privacy ?? status?.privacy) && <p className="text-xs text-sky-100/80">{last?.privacy ?? status?.privacy}</p>}
      </div>
    </div>
  );
}

export function ReadOnlyLine() {
  return (
    <p className="flex items-center gap-1.5 text-xs text-slate-400">
      <ShieldCheck size={14} className="shrink-0 text-emerald-400" aria-hidden="true" />
      The assistant is read-only: it can look things up and explain, it cannot change anything or run scans.
    </p>
  );
}
