"use client";
import { CheckCircle2, Lock, Circle } from "lucide-react";
import { useState } from "react";
import { Button, Card, Field, inputClass } from "@/components/ui";
import { ApiError, post } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/format";

const MIN_LEN = 10; // backend PASSWORD_MIN_LEN (core/security.py)
const COMMON = ["password123", "1234567890", "qwerty12345", "aegistwin123"];

function Rule({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className={cn("flex items-center gap-1.5", ok ? "text-emerald-300" : "text-slate-400")}>
      {ok ? <CheckCircle2 size={13} aria-hidden="true" /> : <Circle size={13} aria-hidden="true" />}
      {children}
      <span className="sr-only">{ok ? " – met" : " – not met yet"}</span>
    </li>
  );
}

export function SecurityTab() {
  const { user } = useAuth();
  const [cur, setCur] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field: "current" | "new" | "form"; text: string } | null>(null);
  const [done, setDone] = useState(false);
  if (!user) return null;

  const lenOk = pw.length >= MIN_LEN;
  const mixOk = /[A-Za-z]/.test(pw) && /\d/.test(pw);
  const commonOk = pw.length > 0 && !COMMON.includes(pw.toLowerCase());
  const matchOk = pw.length > 0 && pw === pw2;
  const diffOk = pw.length > 0 && pw !== cur;
  const valid = cur.length > 0 && lenOk && mixOk && commonOk && matchOk && diffOk;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (user?.is_demo || !valid || busy) return;
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      await post("/auth/change-password", { current_password: cur, new_password: pw });
      setDone(true);
      setCur("");
      setPw("");
      setPw2("");
    } catch (err) {
      if (err instanceof ApiError) setError({ field: err.status === 400 ? "current" : err.status === 422 ? "new" : "form", text: err.message });
      else setError({ field: "form", text: "Could not reach the server. Your password was not changed." });
    } finally {
      setBusy(false);
    }
  }
  const type = show ? "text" : "password";

  return (
    <Card title="Change password" subtitle="Changing your password signs you out of all other sessions; this one stays signed in.">
      {user.is_demo && (
        <p className="mb-4 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
          <Lock size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
          The guest demo account has no password and cannot be changed. Register an account to manage a password.
        </p>
      )}
      <form onSubmit={submit} className="max-w-md space-y-4" noValidate>
        <Field label="Current password">
          <input className={inputClass} type={type} value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" disabled={user.is_demo} maxLength={200} aria-invalid={error?.field === "current" ? true : undefined} />
        </Field>
        {error?.field === "current" && <p role="alert" className="-mt-2 text-sm text-rose-300">{error.text}</p>}
        <Field label="New password">
          <input className={inputClass} type={type} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" disabled={user.is_demo} maxLength={200} aria-describedby="pw-rules" aria-invalid={error?.field === "new" ? true : undefined} />
        </Field>
        <ul id="pw-rules" className="-mt-2 space-y-1 text-xs" aria-label="Password rules">
          <Rule ok={lenOk}>At least {MIN_LEN} characters</Rule>
          <Rule ok={mixOk}>A mix of letters and digits</Rule>
          <Rule ok={commonOk}>Not a commonly used password</Rule>
          <Rule ok={diffOk}>Different from the current password</Rule>
        </ul>
        {error?.field === "new" && <p role="alert" className="text-sm text-rose-300">{error.text}</p>}
        <Field label="Repeat new password" hint={pw2 && !matchOk ? <span className="text-amber-300">The two passwords do not match yet.</span> : undefined}>
          <input className={inputClass} type={type} value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" disabled={user.is_demo} maxLength={200} />
        </Field>
        <label className="flex items-center gap-2 text-sm text-slate-300">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} disabled={user.is_demo} /> Show passwords
        </label>
        {error?.field === "form" && <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">{error.text}</div>}
        {done && (
          <p role="status" className="flex items-start gap-2 text-sm text-emerald-300">
            <CheckCircle2 size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> Password changed. Your other sessions were signed out.
          </p>
        )}
        <Button type="submit" disabled={user.is_demo || !valid || busy}>
          {busy ? "Changing…" : "Change password"}
        </Button>
      </form>
    </Card>
  );
}
