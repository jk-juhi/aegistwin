"use client";
import { Bug, CheckCircle2, Lightbulb, MessageSquare, MoreHorizontal, Star, ThumbsUp } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type ComponentType } from "react";
import { Dialog } from "@/components/overlay/Dialog";
import { Button, btnClass, inputClass } from "@/components/ui";
import { ApiError, post } from "@/lib/api";
import { cn } from "@/lib/format";

export const FEEDBACK_CATEGORIES = [
  { key: "bug", label: "Bug", icon: Bug },
  { key: "idea", label: "Idea", icon: Lightbulb },
  { key: "praise", label: "Praise", icon: ThumbsUp },
  { key: "other", label: "Other", icon: MoreHorizontal },
] as const satisfies readonly { key: string; label: string; icon: ComponentType<{ size?: number }> }[];
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number]["key"];

const MAX = 2000; // backend limit for `message`
const RATING_WORDS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];

function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 429) return "Too many feedback messages from this network just now. Please try again in a while.";
    if (e.status === 422) return `The feedback could not be accepted: ${e.message}`;
    return e.message;
  }
  return "Could not reach the server. Check your connection and try again.";
}

function FeedbackForm({ onClose }: { onClose: () => void }) {
  const pathname = usePathname();
  const uid = useId();
  const [category, setCategory] = useState<FeedbackCategory>("idea");
  const [rating, setRating] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [sent, setSent] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (sent) closeRef.current?.focus(); // the submit button just unmounted: keep focus inside the dialog
  }, [sent]);

  // The backend has no category field, so the category travels as a "[category] " prefix inside `message` (the admin inbox understands it).
  const prefix = `[${category}] `;
  const limit = MAX - prefix.length;
  const needMessage = category !== "praise";
  const problems = [rating === 0 ? "Choose a rating from 1 to 5." : null, needMessage && !message.trim() ? "Please write a short message." : null].filter(Boolean) as string[];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (problems.length || busy) return;
    setBusy(true);
    setError(null);
    try {
      await post("/feedback", { rating, message: `${prefix}${message.trim()}`.slice(0, MAX), page: pathname?.slice(0, 200) });
      setSent(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="py-2 text-center" role="status">
        <CheckCircle2 className="mx-auto text-emerald-400" size={32} />
        <p className="mt-3 text-sm font-medium text-white">Thank you – your feedback was stored.</p>
        <p className="mt-1 text-xs text-slate-400">It is read by the people running this demo. There is no automated reply, so we cannot answer you directly from here.</p>
        <button ref={closeRef} type="button" className={btnClass("secondary", "md", "mt-4")} onClick={onClose}>
          Close
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <fieldset>
        <legend className="mb-1.5 text-sm text-slate-300">Category</legend>
        <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Category">
          {FEEDBACK_CATEGORIES.map(({ key, label, icon: Icon }) => (
            <label key={key} className={cn("flex cursor-pointer flex-col items-center gap-1 rounded-lg border px-2 py-2 text-xs transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-400", category === key ? "border-brand-400 bg-brand-500/15 text-white" : "border-ink-600 bg-ink-900 text-slate-300 hover:bg-ink-800")}>
              <input type="radio" name={`${uid}-cat`} value={key} checked={category === key} onChange={() => setCategory(key)} className="sr-only" />
              <Icon size={16} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-1.5 text-sm text-slate-300">
          Rating <span className="text-slate-500">(1–5, required)</span>
        </legend>
        <div className="flex items-center gap-1" role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer rounded p-0.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-400">
              <input type="radio" name={`${uid}-rating`} value={n} checked={rating === n} onChange={() => setRating(n)} className="sr-only" aria-label={`${n} of 5 – ${RATING_WORDS[n]}`} />
              <Star size={24} className={cn("transition", n <= rating ? "fill-amber-400 text-amber-400" : "text-slate-600 hover:text-slate-400")} aria-hidden="true" />
            </label>
          ))}
          <span className="ml-2 text-xs text-slate-400" aria-live="polite">
            {rating ? RATING_WORDS[rating] : "Not rated"}
          </span>
        </div>
      </fieldset>

      <div>
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <label htmlFor={`${uid}-msg`} className="text-sm text-slate-300">
            Message {!needMessage && <span className="text-slate-500">(optional)</span>}
          </label>
          <span id={`${uid}-count`} className={cn("text-xs tabular-nums text-slate-500", message.length > limit - 100 && "text-amber-300")}>
            {message.length}/{limit}
          </span>
        </div>
        <textarea
          id={`${uid}-msg`}
          data-autofocus
          rows={5}
          maxLength={limit}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          aria-describedby={`${uid}-count ${uid}-note`}
          aria-invalid={touched && needMessage && !message.trim() ? true : undefined}
          placeholder={category === "bug" ? "What happened, and what did you expect?" : category === "idea" ? "What would make this more useful?" : category === "praise" ? "What worked well?" : "Tell us more"}
          className={cn(inputClass, "resize-y")}
        />
        <p id={`${uid}-note`} className="mt-1 text-xs text-slate-500">
          Sent with the current page ({pathname}). Do not include passwords or personal data.
        </p>
      </div>

      {touched && problems.length > 0 && (
        <ul role="alert" className="list-disc rounded-lg border border-amber-500/30 bg-amber-500/10 py-2 pl-7 pr-3 text-sm text-amber-200">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {error && (
        <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? "Sending…" : "Send feedback"}
        </Button>
      </div>
    </form>
  );
}

/** Topbar button + dialog that posts to POST /api/feedback. */
export function FeedbackButton() {
  const [open, setOpen] = useState(false);
  const [formKey, setFormKey] = useState(0); // remount the form for a fresh state each time it is opened
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setFormKey((k) => k + 1);
          setOpen(true);
        }}
        aria-haspopup="dialog"
        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-slate-300 hover:bg-ink-800 hover:text-white"
        title="Send feedback"
      >
        <MessageSquare size={16} aria-hidden="true" />
        <span className="hidden md:inline">Feedback</span>
        <span className="sr-only md:hidden">Send feedback</span>
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Send feedback" description="Tell us what is broken, missing or working well in this demo.">
        <FeedbackForm key={formKey} onClose={() => setOpen(false)} />
      </Dialog>
    </>
  );
}
