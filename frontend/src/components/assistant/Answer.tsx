"use client";
import { AlertTriangle, BookOpen, Check, ChevronDown, CircleDashed, Database, ExternalLink, FileText, Info, ShieldCheck, Wrench } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Markdown } from "@/components/Markdown";
import { Badge } from "@/components/ui";
import { cn, fmtTime } from "@/lib/format";
import type { AnswerSource, ChatResponse, ToolUse } from "./types";

export const RULES_LABEL = "Rules-based analyst – not an LLM";
/** The rules-based analyst uses single newlines as intended line breaks (title line, then body); Markdown would otherwise fold them into one paragraph. */
const keepLineBreaks = (t: string) => t.replace(/([^\n])\n(?!\n|\s*[-*+] |\s*\d+[.)] |#|>|\||```)/g, "$1  \n");
const LONG_ANSWER = 2200; // characters; longer answers start collapsed with a "Show full answer" toggle

export function ModeBadge({ mode, model, className }: { mode: "llm" | "rules"; model?: string | null; className?: string }) {
  return mode === "llm" ? (
    <Badge tone="brand" className={className}>
      <Info size={11} aria-hidden="true" /> LLM: {model ?? "unknown model"}
    </Badge>
  ) : (
    <Badge tone="warn" className={className}>
      <AlertTriangle size={11} aria-hidden="true" /> {RULES_LABEL}
    </Badge>
  );
}

const ORIGIN: Record<string, { label: string; icon: typeof Database }> = {
  live_data: { label: "live data", icon: Database },
  model_output: { label: "model output", icon: ShieldCheck },
  document: { label: "documentation", icon: FileText },
};

function SourceRow({ s }: { s: AnswerSource }) {
  const origin = ORIGIN[s.origin] ?? { label: s.origin, icon: Database };
  const Icon = origin.icon;
  const internal = !!s.link && s.link.startsWith("/");
  const external = !!s.link && /^https?:\/\//i.test(s.link);
  // colour goes on an inner span: globals.css has an unlayered `a { color: inherit }` that beats Tailwind's layered text-* utilities on anchors
  const title = <span className={cn("min-w-0 break-words", internal || external ? "text-brand-300" : "text-slate-200")}>{s.title}</span>;
  return (
    <li className="flex flex-wrap items-start gap-x-2 gap-y-1 rounded-lg bg-ink-900/70 px-2.5 py-1.5 text-xs">
      <span className="rounded bg-ink-700 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-100">{s.id}</span>
      <span className="flex min-w-0 flex-1 basis-48 flex-wrap items-center gap-x-2 gap-y-0.5">
        {internal ? (
          <Link href={s.link!} className="inline-flex items-center gap-1 underline-offset-2 hover:underline">
            {title}
          </Link>
        ) : external ? (
          <a href={s.link!} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-brand-300 underline-offset-2 hover:underline">
            {title} <ExternalLink size={11} aria-hidden="true" />
          </a>
        ) : (
          title
        )}
        <span className="inline-flex items-center gap-1 text-slate-500" title={`kind: ${s.kind} · ref: ${s.ref}`}>
          <Icon size={11} aria-hidden="true" /> {s.kind} · {origin.label}
        </span>
      </span>
      {s.cited ? (
        <span className="inline-flex items-center gap-1 text-emerald-300" title="This source is cited in the answer text, e.g. [S1]">
          <Check size={12} aria-hidden="true" /> cited
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 text-slate-500" title="The analyst looked at this source but the answer text does not cite it">
          <CircleDashed size={12} aria-hidden="true" /> consulted
        </span>
      )}
    </li>
  );
}

function ToolChip({ t }: { t: ToolUse }) {
  const args = Object.keys(t.args ?? {}).length ? JSON.stringify(t.args) : "no arguments";
  return (
    <span
      title={`${t.name}(${args}) – ${t.ok ? "ok" : "failed"}, ${Math.round(t.ms)} ms`}
      className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] ring-1 ring-inset", t.ok ? "bg-ink-800 text-slate-300 ring-ink-600" : "bg-rose-500/10 text-rose-300 ring-rose-500/30")}
    >
      <Wrench size={10} aria-hidden="true" />
      {t.name}
      {!t.ok && <span className="font-sans"> (failed)</span>}
    </span>
  );
}

function About({ res }: { res: ChatResponse }) {
  const rows: [string, string | null][] = [
    ["Answered by", res.mode === "llm" ? `LLM (${res.model})` : res.model],
    ["Fallback reason", res.fallback_reason],
    ["Notice", res.notice],
  ];
  if (res.usage) rows.push(["Usage", [res.usage.input_tokens != null && `${res.usage.input_tokens} input tokens`, res.usage.output_tokens != null && `${res.usage.output_tokens} output tokens`, res.usage.tool_rounds != null && `${res.usage.tool_rounds} tool rounds`].filter(Boolean).join(", ") || null]);
  return (
    <details className="group rounded-lg border border-ink-700/70 bg-ink-900/50 text-xs">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-2 text-slate-400 hover:text-slate-200">
        <ChevronDown size={13} className="transition group-open:rotate-180" aria-hidden="true" /> About this answer
      </summary>
      <div className="space-y-2 border-t border-ink-700/60 px-3 py-2.5 text-slate-400">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          {rows
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-slate-500">{k}</dt>
                <dd className="break-words text-slate-300">{v}</dd>
              </div>
            ))}
        </dl>
        <p>{res.disclosure}</p>
        {res.privacy ? <p className="text-slate-300">Privacy: {res.privacy}</p> : <p>Privacy: in rules-based mode nothing leaves this deployment – no text is sent to an external AI provider.</p>}
      </div>
    </details>
  );
}

/** One assistant answer: Markdown body, grounding flag, tool chips, sources (cited vs consulted), notes and the "About this answer" disclosure. */
export function Answer({ res, ts }: { res: ChatResponse; ts: number }) {
  const long = res.answer.length > LONG_ANSWER;
  const [expanded, setExpanded] = useState(!long);
  const nCited = res.sources.filter((s) => s.cited).length;
  return (
    <article className="space-y-3 rounded-xl border border-ink-700/70 bg-ink-850 p-3.5 sm:p-4" aria-label="Analyst answer">
      <header className="flex flex-wrap items-center gap-2">
        <ModeBadge mode={res.mode} model={res.model} />
        {res.grounded ? (
          <Badge tone="ok" className="gap-1">
            <Check size={11} aria-hidden="true" /> Grounded: {res.sources.length} source{res.sources.length === 1 ? "" : "s"}
          </Badge>
        ) : (
          <Badge tone="warn" className="gap-1" >
            <AlertTriangle size={11} aria-hidden="true" /> Not grounded: no platform source used
          </Badge>
        )}
        <span className="ml-auto text-[11px] text-slate-500">{fmtTime(ts / 1000)}</span>
      </header>

      <div className={cn("relative min-w-0 overflow-x-auto break-words", !expanded && "max-h-80 overflow-y-hidden")}>
        <Markdown>{res.mode === "rules" ? keepLineBreaks(res.answer) : res.answer}</Markdown>
        {!expanded && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-ink-850 to-transparent" aria-hidden="true" />}
      </div>
      {long && (
        <button type="button" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded} className="text-xs text-brand-300 underline-offset-2 hover:underline">
          {expanded ? "Show less" : `Show full answer (${res.answer.length.toLocaleString("en-US")} characters)`}
        </button>
      )}

      {res.invalid_citations_removed > 0 && (
        <p role="note" className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <AlertTriangle size={14} className="mt-px shrink-0" aria-hidden="true" />
          {res.invalid_citations_removed} citation{res.invalid_citations_removed === 1 ? "" : "s"} in the model&apos;s draft pointed to sources that do not exist and {res.invalid_citations_removed === 1 ? "was" : "were"} removed. Treat the affected statements with extra caution.
        </p>
      )}
      {res.mode === "llm" && res.notice && (
        <p role="note" className="flex items-start gap-2 rounded-lg border border-ink-600 bg-ink-900/60 px-3 py-2 text-xs text-slate-300">
          <Info size={14} className="mt-px shrink-0 text-brand-300" aria-hidden="true" />
          {res.notice}
        </p>
      )}

      {res.sources.length > 0 ? (
        <section aria-label="Sources">
          <h3 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <BookOpen size={12} aria-hidden="true" /> Sources <span className="font-normal normal-case tracking-normal text-slate-500">({nCited} cited, {res.sources.length - nCited} consulted)</span>
          </h3>
          <ul className="space-y-1">
            {res.sources.map((s) => (
              <SourceRow key={s.id} s={s} />
            ))}
          </ul>
        </section>
      ) : (
        <p className="text-xs text-slate-500">No sources were attached to this answer, so nothing in it could be checked against platform data.</p>
      )}

      {res.tools_used.length > 0 && (
        <section aria-label="Tools used" className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Tools used</span>
          {res.tools_used.map((t, i) => (
            <ToolChip key={i} t={t} />
          ))}
        </section>
      )}

      <About res={res} />
    </article>
  );
}
