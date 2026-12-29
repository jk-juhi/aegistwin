"use client";
import { Bot, Loader2, MessageSquareText, RotateCcw, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Answer, ModeBadge } from "@/components/assistant/Answer";
import { Composer } from "@/components/assistant/Composer";
import { ModeBanner, ReadOnlyLine } from "@/components/assistant/ModeBanner";
import type { AssistantStatus, ChatMsg, ChatResponse } from "@/components/assistant/types";
import { useChat } from "@/components/assistant/useChat";
import { Badge, Card, ErrorBox, PageHeader, Spinner, btnClass } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn, fmtTime } from "@/lib/format";
import { useFetch } from "@/lib/hooks";

const TOOL_LABEL: Record<string, string> = {
  get_overview: "plant overview",
  list_assets: "asset list",
  get_asset: "asset details",
  get_telemetry_summary: "telemetry summaries",
  get_rul_estimate: "remaining-useful-life estimates",
  predict_failure_risk: "failure-risk predictions",
  list_incidents: "incident list",
  get_incident: "incident details",
  search_security_events: "security-event search",
  get_security_summary: "security summary",
  get_model_status: "model status",
  search_knowledge: "documentation search",
};

const INCIDENT_RE = /^INC-\d{1,10}$/i;
const ASSET_RE = /^[A-Za-z0-9_.-]{1,40}$/;

/** Generic starter prompts with the permission each one needs (the API enforces the same rules per tool). */
const STARTERS: { q: string; perm?: string }[] = [
  { q: "Give me an overview of the plant", perm: "read:ops" },
  { q: "Which machine needs attention first?", perm: "read:ops" },
  { q: "Explain the latest incident", perm: "read:incident_summary" },
  { q: "How does the correlation engine decide a verdict?" },
  { q: "What is the status of the ML models?", perm: "read:models" },
];

function PromptList({ prompts, onPick, disabled }: { prompts: string[]; onPick: (q: string) => void; disabled?: boolean }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {prompts.map((q) => (
        <li key={q}>
          <button type="button" disabled={disabled} onClick={() => onPick(q)} className="rounded-full border border-ink-600 bg-ink-900 px-3 py-1.5 text-left text-xs text-slate-200 transition hover:border-brand-400 hover:bg-ink-800 disabled:opacity-50">
            {q}
          </button>
        </li>
      ))}
    </ul>
  );
}

function ErrorBubble({ m, onRetry }: { m: Extract<ChatMsg, { role: "error" }>; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-sm text-rose-100">
      <p className="font-medium text-rose-200">{m.title}</p>
      <p className="mt-1 text-rose-100/90">{m.detail}</p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {(m.kind === "rate_limit" || m.kind === "network" || m.kind === "other") && (
          <button type="button" onClick={onRetry} className={btnClass("secondary", "sm")}>
            <RotateCcw size={12} aria-hidden="true" /> Try again
          </button>
        )}
        {m.kind === "auth" && (
          <Link href="/login?next=/app/ai-analyst" className={btnClass("secondary", "sm")}>
            Sign in
          </Link>
        )}
      </div>
    </div>
  );
}

function AnalystPage() {
  const { user, can } = useAuth();
  const status = useFetch<AssistantStatus>("/assistant/status");
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);

  const chat = useChat(user?.id, { onAborted: (t) => setDraft((d) => d || t) });

  // --- page context from deep links: ?incident=INC-… or ?asset=… becomes the API's `page` field -----------------------------------------
  const incident = sp.get("incident");
  const asset = sp.get("asset");
  const context = useMemo(() => {
    if (incident && INCIDENT_RE.test(incident)) return { kind: "incident" as const, id: incident.toUpperCase(), page: `/app/incidents/${incident.toUpperCase()}` };
    if (asset && ASSET_RE.test(asset)) return { kind: "asset" as const, id: asset, page: `/app/machines/${asset}` };
    return null;
  }, [incident, asset]);

  const stripParams = useCallback(
    (...names: string[]) => {
      const p = new URLSearchParams(sp.toString());
      names.forEach((n) => p.delete(n));
      const qs = p.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [sp, router, pathname],
  );

  const submit = useCallback(
    async (text: string) => {
      const t = text.trim();
      if (!t || chat.pending) return;
      setDraft("");
      await chat.send(t, context?.page);
    },
    [chat, context],
  );

  // --- ?q= prefills the box once; ?q=…&send=1 also asks it once --------------------------------------------------------------------------
  const consumed = useRef(false);
  const q = sp.get("q");
  useEffect(() => {
    if (consumed.current || !q || !chat.ready || !user) return;
    consumed.current = true;
    const text = q.slice(0, 2000);
    if (sp.get("send") === "1") {
      void submit(text);
    } else {
      setDraft(text);
      inputRef.current?.focus();
    }
    stripParams("q", "send");
  }, [q, chat.ready, user, sp, submit, stripParams]);

  // --- scroll: answers start at their top, everything else follows the bottom -----------------------------------------------------------
  const lastId = chat.messages[chat.messages.length - 1]?.id;
  const lastRole = chat.messages[chat.messages.length - 1]?.role;
  useEffect(() => {
    const box = logRef.current;
    if (!box || !lastId) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior: ScrollBehavior = reduce ? "auto" : "smooth";
    const el = box.querySelector<HTMLElement>(`[data-msg-id="${lastId}"]`);
    if (el && lastRole !== "user") box.scrollTo({ top: box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - 8, behavior });
    else box.scrollTo({ top: box.scrollHeight, behavior });
  }, [lastId, lastRole, chat.pending]);

  const lastAnswer: ChatResponse | null = useMemo(() => {
    for (let i = chat.messages.length - 1; i >= 0; i--) {
      const m = chat.messages[i];
      if (m.role === "assistant") return m.res;
    }
    return null;
  }, [chat.messages]);

  const forbidden = status.error instanceof ApiError && status.error.status === 403;
  const st = status.data;

  const starters = useMemo(() => {
    const base = STARTERS.filter((s) => !s.perm || can(s.perm)).map((s) => s.q);
    const ctxPrompts =
      context?.kind === "incident"
        ? [`Explain incident ${context.id} and what I should check first`]
        : context?.kind === "asset"
          ? [`Tell me about ${context.id}`, `Does ${context.id} show any anomaly or failure risk?`]
          : [];
    return [...ctxPrompts, ...base];
  }, [can, context]);
  const extra = useMemo(() => {
    const have = new Set(starters.map((s) => s.toLowerCase()));
    return (st?.suggestions ?? []).filter((s) => !have.has(s.toLowerCase()));
  }, [st, starters]);

  if (forbidden) {
    return (
      <div>
        <PageHeader title="AI Analyst" />
        <Card>
          <p className="text-sm text-slate-300">Your role cannot use the AI analyst. It needs the “read:ops” permission, which every standard role has, so your account may have been restricted. Ask an administrator.</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col lg:h-[calc(100dvh-6.75rem)] lg:min-h-[34rem]">
      <PageHeader
        title="AI Analyst"
        subtitle="Ask about the simulated plant, its incidents and how the platform works. Answers cite their sources."
        actions={status.loading && !st ? <Spinner label="Checking mode…" /> : st ? <ModeBadge mode={st.mode} model={st.model} /> : <Badge tone="slate">Mode unknown</Badge>}
      />

      <div className="mb-3 shrink-0 space-y-2">
        {status.error && !forbidden && <ErrorBox error={status.error} retry={status.reload} />}
        <ModeBanner status={st} last={lastAnswer} />
      </div>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:grid-rows-[minmax(0,1fr)]">
        <section aria-label="Conversation" className="flex h-[72dvh] min-h-[26rem] min-w-0 flex-col overflow-hidden rounded-xl border border-ink-700/70 bg-ink-850/80 shadow-sm lg:h-auto lg:min-h-0">
          <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-ink-700/60 px-4 py-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold tracking-wide text-slate-100">
              <MessageSquareText size={15} aria-hidden="true" /> Conversation
            </h2>
            <ReadOnlyLine />
          </div>
          {context && (
            <div className="flex shrink-0 items-center gap-2 border-b border-ink-700/60 bg-ink-900/60 px-4 py-2 text-xs text-slate-300">
              <span className="text-slate-500">Page context sent with your questions:</span>
              <Badge tone="brand">{context.kind === "incident" ? `Incident ${context.id}` : `Machine ${context.id}`}</Badge>
              <button type="button" onClick={() => stripParams("incident", "asset")} className="ml-auto inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-slate-400 hover:text-white" aria-label="Remove page context">
                <X size={12} aria-hidden="true" /> Remove
              </button>
            </div>
          )}

          <div ref={logRef} role="log" aria-live="polite" aria-relevant="additions" aria-label="Conversation with the AI analyst" aria-busy={chat.pending} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 sm:p-4">
            {chat.messages.length === 0 && !chat.pending && (
              <div className="mx-auto max-w-xl py-4 text-center">
                <Bot className="mx-auto text-brand-300" size={28} aria-hidden="true" />
                <h2 className="mt-2 text-sm font-semibold text-white">What would you like to know?</h2>
                <p className="mt-1 text-xs text-slate-400">Try one of these, or type your own question. Everything it can see is simulated data.</p>
                <div className="mt-3 flex justify-center text-left">
                  <PromptList prompts={starters} onPick={(q) => void submit(q)} />
                </div>
              </div>
            )}
            {chat.messages.map((m) => (
              <div key={m.id} data-msg-id={m.id}>
                {m.role === "user" ? (
                  <div className="flex justify-end">
                    <div className="max-w-[88%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-brand-600/30 px-3.5 py-2 text-sm text-slate-50 ring-1 ring-inset ring-brand-400/30">
                      <span className="sr-only">You asked: </span>
                      {m.content}
                      <div className="mt-0.5 text-right text-[10px] text-slate-400">{fmtTime(m.ts / 1000)}</div>
                    </div>
                  </div>
                ) : m.role === "assistant" ? (
                  <Answer res={m.res} ts={m.ts} />
                ) : (
                  <ErrorBubble m={m} onRetry={() => chat.retry(m.id, context?.page)} />
                )}
              </div>
            ))}
            {chat.pending && (
              <div role="status" className="flex items-center gap-2 rounded-xl border border-ink-700/70 bg-ink-850 px-3.5 py-3 text-sm text-slate-300">
                <Loader2 size={15} className="animate-spin text-brand-300" aria-hidden="true" /> Looking things up…
                <span className="text-xs text-slate-500">(read-only lookups; you can stop at any time)</span>
              </div>
            )}
          </div>

          <div className="shrink-0">
            <Composer value={draft} onChange={setDraft} onSend={() => void submit(draft)} onStop={chat.stop} onClear={chat.clear} pending={chat.pending} canClear={chat.messages.length > 0} inputRef={inputRef} disabled={!user} />
          </div>
        </section>

        <aside className="space-y-4 lg:min-h-0 lg:overflow-y-auto" aria-label="Analyst help">
          <Card title="Try asking" pad>
            <PromptList prompts={starters} onPick={(q) => void submit(q)} disabled={chat.pending} />
            {extra.length > 0 && (
              <details className="mt-3 text-xs">
                <summary className="cursor-pointer text-slate-400 hover:text-slate-200">More for your role ({extra.length})</summary>
                <div className="mt-2">
                  <PromptList prompts={extra} onPick={(q) => void submit(q)} disabled={chat.pending} />
                </div>
              </details>
            )}
          </Card>
          <Card title="What it can look up">
            {st ? (
              st.tools.length ? (
                <ul className="flex flex-wrap gap-1.5">
                  {st.tools.map((t) => (
                    <li key={t} title={t} className={cn("rounded-full bg-ink-800 px-2 py-0.5 text-[11px] text-slate-300 ring-1 ring-inset ring-ink-600")}>
                      {TOOL_LABEL[t] ?? t}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-400">No lookups are available to your role.</p>
              )
            ) : (
              <p className="text-xs text-slate-500">{status.loading ? "Loading…" : "Unavailable."}</p>
            )}
            <p className="mt-3 text-xs text-slate-500">Lookups are limited by your role: the analyst only reads what you could open yourself.</p>
          </Card>
          {st && (
            <Card title="Please note">
              <p className="text-xs leading-relaxed text-slate-400">{st.disclosure}</p>
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Spinner label="Loading the AI analyst…" />}>
      <AnalystPage />
    </Suspense>
  );
}
