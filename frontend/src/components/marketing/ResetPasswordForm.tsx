"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, LinkButton } from "@/components/ui";
import { ApiError, post } from "@/lib/api";
import { AuthShell } from "./AuthShell";
import { authErrorText } from "./LoginForm";
import { PasswordFieldGroup, PasswordInput, PasswordPolicy, passwordOk } from "./PasswordField";

export function ResetPasswordForm() {
  const token = useSearchParams().get("token") ?? "";
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<{ text: string; expired: boolean } | null>(null);
  const mismatch = again.length > 0 && again !== password;
  const canSubmit = !!token && passwordOk(password) && password === again && !busy;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setErr(null);
    try {
      await post("/auth/reset-password", { token, password });
      setDone(true);
    } catch (e2) {
      setErr({ text: authErrorText(e2), expired: e2 instanceof ApiError && e2.status === 400 });
    } finally {
      setBusy(false);
    }
  };

  if (!token) {
    return (
      <AuthShell title="Reset link missing" subtitle="This page needs the link from your reset e-mail." footer={<Link href="/login" className="text-brand-300 hover:text-brand-200">Back to sign in</Link>}>
        <div role="alert" className="mb-4 rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">No reset token was found in the address. Open the link exactly as it was sent, or request a new one.</div>
        <LinkButton href="/forgot-password" className="w-full">Request a new link</LinkButton>
      </AuthShell>
    );
  }
  return (
    <AuthShell title="Choose a new password" subtitle="Signing in again will be required on every device after a reset." footer={<Link href="/login" className="text-brand-300 hover:text-brand-200">Back to sign in</Link>}>
      {done ? (
        <div role="status" className="space-y-4">
          <p className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 p-3 text-sm text-emerald-100">Your password has been changed and all existing sessions were signed out.</p>
          <LinkButton href="/login" className="w-full">Sign in</LinkButton>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <PasswordFieldGroup label="New password">{(id) => <PasswordInput id={id} value={password} onChange={setPassword} autoComplete="new-password" describedBy="pw-policy" />}</PasswordFieldGroup>
            <PasswordPolicy password={password} id="pw-policy" />
          </div>
          <div>
            <PasswordFieldGroup label="Repeat new password">{(id) => <PasswordInput id={id} name="password-repeat" value={again} onChange={setAgain} autoComplete="new-password" describedBy={mismatch ? "pw-mismatch" : undefined} />}</PasswordFieldGroup>
            {mismatch && <p id="pw-mismatch" className="mt-1.5 text-xs text-rose-300">The two passwords do not match.</p>}
          </div>
          {err && (
            <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">
              {err.text}
              {err.expired && <> <Link href="/forgot-password" className="underline">Request a new link</Link>.</>}
            </div>
          )}
          <Button type="submit" disabled={!canSubmit} className="w-full" aria-busy={busy}>{busy ? "Saving…" : "Set new password"}</Button>
        </form>
      )}
    </AuthShell>
  );
}
