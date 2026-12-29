"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/lib/api";
import { trackUsage } from "@/lib/usage";
import { MAX_HISTORY_TURNS, MAX_MESSAGE, MAX_TURN_CHARS, PAGE_PATTERN, type ChatMsg, type ChatResponse } from "./types";

const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const STORE_MAX = 30;

/** Last ≤10 successful turns, starting with a user turn (what the API accepts). A user turn whose answer failed is left out. */
export function buildHistory(msgs: ChatMsg[]): { role: "user" | "assistant"; content: string }[] {
  const out: { role: "user" | "assistant"; content: string }[] = [];
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    if (m.role === "user" && msgs[i + 1]?.role === "assistant") {
      out.push({ role: "user", content: m.content.slice(0, MAX_TURN_CHARS) });
      out.push({ role: "assistant", content: (msgs[i + 1] as { content: string }).content.slice(0, MAX_TURN_CHARS) });
      i++;
    }
  }
  const last = out.slice(-MAX_HISTORY_TURNS);
  while (last.length && last[0].role !== "user") last.shift();
  return last;
}

function toError(e: unknown): Extract<ChatMsg, { role: "error" }> {
  const base = { id: uid(), role: "error" as const, ts: Date.now() };
  if (e instanceof ApiError) {
    if (e.status === 429) return { ...base, kind: "rate_limit", title: "Rate limit reached", detail: "The analyst limits how many questions can be asked in a short window. Wait a few minutes (the window slides, so a slot may free up sooner), then try again. Your question was not answered." };
    if (e.status === 403) return { ...base, kind: "forbidden", title: "Your role cannot use this", detail: e.message };
    if (e.status === 401) return { ...base, kind: "auth", title: "Session expired", detail: "Your session is no longer valid. Sign in again to continue." };
    if (e.status === 422) return { ...base, kind: "other", title: "The question was not accepted", detail: e.message };
    return { ...base, kind: "other", title: `The analyst could not answer (HTTP ${e.status})`, detail: e.message };
  }
  return { ...base, kind: "network", title: "Could not reach the server", detail: "The request failed before an answer came back (network error or the backend is restarting). Check your connection and try again." };
}

/** Conversation state for the AI analyst. Messages live in React state (and in sessionStorage for this tab so following a source link does not lose them). */
export function useChat(userId: string | undefined, opts: { onAborted?: (text: string) => void } = {}) {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(false);
  const ctl = useRef<AbortController | null>(null);
  const skipRestore = useRef(false);
  const msgsRef = useRef<ChatMsg[]>([]);
  const onAborted = useRef(opts.onAborted);
  useEffect(() => {
    onAborted.current = opts.onAborted;
  });
  useEffect(() => {
    msgsRef.current = messages;
  }, [messages]);

  const key = userId ? `aegis.analyst.v1:${userId}` : null;
  useEffect(() => {
    if (!key) return;
    try {
      const raw = window.sessionStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as ChatMsg[];
        if (Array.isArray(parsed)) setMessages(parsed.filter((m) => m && (m.role === "user" || m.role === "assistant")));
      }
    } catch {
      /* ignore corrupt storage */
    }
    setReady(true);
  }, [key]);
  useEffect(() => {
    if (!key || !ready) return;
    try {
      window.sessionStorage.setItem(key, JSON.stringify(messages.filter((m) => m.role !== "error").slice(-STORE_MAX)));
    } catch {
      /* storage full or blocked: the conversation simply is not kept across navigation */
    }
  }, [messages, key, ready]);

  const send = useCallback(async (raw: string, page?: string | null): Promise<boolean> => {
    const text = raw.trim();
    if (!text || text.length > MAX_MESSAGE || ctl.current) return false;
    const history = buildHistory(msgsRef.current);
    const userMsg: ChatMsg = { id: uid(), role: "user", content: text, ts: Date.now() };
    const ac = new AbortController();
    ctl.current = ac;
    setPending(true);
    setMessages((m) => [...m, userMsg]);
    trackUsage("assistant_question", "/app/ai-analyst");
    try {
      const res = await api<ChatResponse>("/assistant/chat", {
        method: "POST",
        body: { message: text, history, ...(page && PAGE_PATTERN.test(page) && page.length <= 200 ? { page } : {}) },
        signal: ac.signal,
      });
      setMessages((m) => [...m, { id: uid(), role: "assistant", content: res.answer, ts: Date.now(), res }]);
      return true;
    } catch (e) {
      if (ac.signal.aborted) {
        setMessages((m) => m.filter((x) => x.id !== userMsg.id));
        if (!skipRestore.current) onAborted.current?.(text); // "Stop": give the question back to the composer
      } else {
        setMessages((m) => [...m, toError(e)]);
      }
      return false;
    } finally {
      if (ctl.current === ac) ctl.current = null;
      skipRestore.current = false;
      setPending(false);
    }
  }, []);

  /** Remove a failed attempt (the question and its error bubble) and ask again. */
  const retry = useCallback(
    (errorId: string, page?: string | null) => {
      const list = msgsRef.current;
      const i = list.findIndex((m) => m.id === errorId);
      const q = i > 0 ? list[i - 1] : null;
      if (!q || q.role !== "user") return;
      const text = q.content;
      const next = list.filter((_, idx) => idx !== i && idx !== i - 1);
      msgsRef.current = next;
      setMessages(next);
      void send(text, page);
    },
    [send],
  );

  const stop = useCallback(() => ctl.current?.abort(), []);
  const clear = useCallback(() => {
    skipRestore.current = !!ctl.current;
    ctl.current?.abort();
    setMessages([]);
    try {
      if (key) window.sessionStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  }, [key]);

  return { messages, pending, ready, send, retry, stop, clear };
}
