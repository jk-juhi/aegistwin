"use client";
import { CircleCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button, Field, inputClass } from "@/components/ui";
import { ApiError, post } from "@/lib/api";

const MAX_MSG = 4000;
type FieldErrors = Partial<Record<"name" | "email" | "message", string>>;

function validate(v: { name: string; email: string; message: string }): FieldErrors {
  const e: FieldErrors = {};
  if (!v.name.trim()) e.name = "Please enter your name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) e.email = "Please enter a valid e-mail address.";
  if (v.message.trim().length < 5) e.message = "Please write at least 5 characters.";
  return e;
}

export function ContactForm() {
  const [v, setV] = useState({ name: "", email: "", company: "", message: "", website: "" });
  const [errs, setErrs] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ text: string; limited: boolean } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const fe = validate(v);
    setErrs(fe);
    if (Object.keys(fe).length) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await post<{ ok: boolean; message?: string }>("/contact", { name: v.name.trim(), email: v.email.trim(), company: v.company.trim() || null, message: v.message.trim(), website: v.website || null });
      setDone(r.message ?? "Thanks – your message has been stored. There is no automated reply.");
      setV({ name: "", email: "", company: "", message: "", website: "" });
    } catch (e2) {
      if (e2 instanceof ApiError) setErr({ text: e2.status === 429 ? `${e2.message} The limit is a few messages per hour per network address.` : e2.message, limited: e2.status === 429 });
      else setErr({ text: e2 instanceof Error ? `Could not reach the server: ${e2.message}` : "Something went wrong.", limited: false });
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div role="status" className="rounded-xl border border-emerald-400/30 bg-emerald-400/5 p-6">
        <div className="flex items-center gap-2 text-emerald-200"><CircleCheck size={18} aria-hidden="true" /><span className="font-semibold">Message stored</span></div>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">{done}</p>
        <Button variant="secondary" className="mt-4" onClick={() => setDone(null)}>Send another message</Button>
      </div>
    );
  }
  const fieldErr = (id: string, m?: string) => (m ? <span id={id} className="mt-1 block text-xs text-rose-300">{m}</span> : null);
  return (
    <form onSubmit={submit} noValidate className="space-y-4" aria-label="Contact form">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name">
          <input name="name" value={v.name} onChange={set("name")} autoComplete="name" required maxLength={120} aria-invalid={!!errs.name} aria-describedby={errs.name ? "c-name-e" : undefined} className={inputClass} />
          {fieldErr("c-name-e", errs.name)}
        </Field>
        <Field label="E-mail">
          <input name="email" type="email" value={v.email} onChange={set("email")} autoComplete="email" required maxLength={254} aria-invalid={!!errs.email} aria-describedby={errs.email ? "c-email-e" : undefined} className={inputClass} />
          {fieldErr("c-email-e", errs.email)}
        </Field>
      </div>
      <Field label="Organisation (optional)">
        <input name="organisation" value={v.company} onChange={set("company")} autoComplete="organization" maxLength={120} className={inputClass} />
      </Field>
      <Field label="Message" hint={<span className="tabular-nums">{v.message.length} / {MAX_MSG}</span>}>
        <textarea name="message" value={v.message} onChange={set("message")} rows={6} required maxLength={MAX_MSG} aria-invalid={!!errs.message} aria-describedby={errs.message ? "c-msg-e" : undefined} className={inputClass} />
        {fieldErr("c-msg-e", errs.message)}
      </Field>
      {/* honeypot: hidden from people and assistive tech, real users leave it empty */}
      <div className="absolute -left-[9999px] h-0 w-0 overflow-hidden" aria-hidden="true">
        <label>Website<input name="website" tabIndex={-1} autoComplete="off" value={v.website} onChange={set("website")} /></label>
      </div>
      {err && (
        <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">
          <b className="block text-rose-100">{err.limited ? "Rate limit reached" : "Could not send your message"}</b>{err.text}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy} aria-busy={busy}>{busy ? "Sending…" : "Send message"}</Button>
        <span className="text-xs text-slate-500">Stored in the demo database. There is no automated reply.</span>
      </div>
    </form>
  );
}
