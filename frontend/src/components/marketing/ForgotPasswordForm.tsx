"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button, Field, inputClass } from "@/components/ui";
import { post } from "@/lib/api";
import { AuthShell } from "./AuthShell";
import { authErrorText } from "./LoginForm";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await post("/auth/forgot-password", { email: email.trim() });
      setDone(true); // identical confirmation whatever the server knows about the address
    } catch (e2) {
      setErr(authErrorText(e2));
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthShell title="Reset your password" subtitle="Enter the e-mail address of your account." footer={<Link href="/login" className="text-brand-300 hover:text-brand-200">Back to sign in</Link>}>
      {done ? (
        <div role="status" className="space-y-3 text-sm leading-relaxed text-slate-300">
          <p className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 p-3 text-emerald-100">If an account with that e-mail exists, a reset link has been sent. The link is valid for 30 minutes.</p>
          <p className="text-xs text-slate-500">This message is the same whether or not the address is registered. If this deployment has no e-mail server configured (as in the demo), no e-mail is sent and an operator can find the link in the server log.</p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="E-mail"><input name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required maxLength={254} className={inputClass} /></Field>
          {err && <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">{err}</div>}
          <Button type="submit" disabled={busy || !email.includes("@")} className="w-full" aria-busy={busy}>{busy ? "Sending…" : "Send reset link"}</Button>
          <p className="text-xs text-slate-500">The guest demo account has no password and cannot be reset.</p>
        </form>
      )}
    </AuthShell>
  );
}
