"use client";
import { Send, Square, Trash2 } from "lucide-react";
import { useEffect, type RefObject } from "react";
import { btnClass } from "@/components/ui";
import { cn } from "@/lib/format";
import { MAX_MESSAGE } from "./types";

/** Message box: Enter sends, Shift+Enter inserts a newline, live character counter (limit 2000), Send / Stop / Clear. */
export function Composer({ value, onChange, onSend, onStop, onClear, pending, canClear, inputRef, disabled }: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  onStop: () => void;
  onClear: () => void;
  pending: boolean;
  canClear: boolean;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  disabled?: boolean;
}) {
  const ref = inputRef;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [value, ref]);

  const len = value.length;
  const over = len - MAX_MESSAGE;
  const empty = !value.trim();
  return (
    <form
      className="border-t border-ink-700/70 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!pending && !empty && over <= 0) onSend();
      }}
    >
      <label htmlFor="analyst-input" className="sr-only">
        Ask the AI analyst
      </label>
      <div className={cn("flex items-end gap-2 rounded-xl border bg-ink-900 p-2 focus-within:border-brand-400", over > 0 ? "border-rose-500/60" : "border-ink-600")}>
        <textarea
          id="analyst-input"
          ref={ref}
          rows={1}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (!pending && !empty && over <= 0) onSend();
            }
          }}
          placeholder="Ask the analyst a question…"
          aria-describedby="analyst-hint analyst-count"
          aria-invalid={over > 0 ? true : undefined}
          className="max-h-40 min-h-[2.25rem] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none disabled:opacity-60"
        />
        {pending ? (
          <button key="stop" type="button" onClick={onStop} className={btnClass("secondary", "md", "shrink-0")}>
            <Square size={14} className="fill-current" aria-hidden="true" /> Stop
          </button>
        ) : (
          <button key="send" type="submit" disabled={empty || over > 0 || disabled} className={btnClass("primary", "md", "shrink-0")}>
            <Send size={14} aria-hidden="true" /> Send
          </button>
        )}
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-3 text-[11px] text-slate-500">
        <span id="analyst-hint" className="hidden sm:inline">
          Enter to send · Shift+Enter for a new line
        </span>
        <span className="flex flex-1 items-center justify-end gap-3 sm:flex-none">
          <button type="button" onClick={onClear} disabled={!canClear} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-slate-400 hover:text-white disabled:opacity-40 disabled:hover:text-slate-400">
            <Trash2 size={12} aria-hidden="true" /> Clear conversation
          </button>
          <span id="analyst-count" className={cn("tabular-nums", over > 0 ? "font-semibold text-rose-300" : len > MAX_MESSAGE - 200 ? "text-amber-300" : "")} aria-live={len > MAX_MESSAGE - 200 ? "polite" : "off"}>
            {len.toLocaleString("en-US")}/{MAX_MESSAGE.toLocaleString("en-US")}
            {over > 0 && ` – ${over} too many`}
          </span>
        </span>
      </div>
    </form>
  );
}
