"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Field, inputClass, Spinner } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { AuthShell } from "./AuthShell";
import { PasswordFieldGroup, PasswordInput } from "./PasswordField";
import { StartDemoButton } from "./StartDemoButton";

/** Only same-origin paths under /app are honoured, so ?next= can never become an open redirect. */
export function safeNext(n: string | null): string {
  return n && /^\/app(?:[/?#]|$)/.test(n) && !/[\\\u0000-\u001f]/.test(n) ? n : "/app/dashboard";
}

export function authErrorText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 429) return `${e.message} (rate limit reached; the limit resets automatically).`;
    return e.message;
  }
  return e instanceof Error ? `Could not reach the server: ${e.message}` : "Something went wrong.";
}

export function SignedInCard({ onOpen }: { onOpen: () => void }) {
  const { user, logout } = useAuth();
  return (
    <div className="space-y-4" role="status">
      <p className="text-sm text-slate-300">
        You are signed in as <b className="text-white">{user?.name}</b> <span className="text-slate-400">({user?.role}{user?.is_demo ? ", guest demo" : ""})</span>.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={onOpen}>Open app</Button>
        <Button variant="secondary" onClick={() => void logout()}>Sign out</Button>
      </div>
    </div>
  );
}

export function LoginForm() {
  const { user, loading, login } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const hasNext = params.get("next") !== null;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await login(email.trim(), password);
      setLeaving(true);
      router.push(next);
    } catch (e2) {
      setErr(authErrorText(e2));
      setBusy(false);
    }
  };

  const signedIn = !loading && !!user && !leaving;
  return (
    <AuthShell
      title="Sign in"
      subtitle={hasNext ? "Sign in to continue to the app." : "Sign in to the AEGISTWIN demo environment."}
      footer={<><Link href="/register" className="text-brand-300 hover:text-brand-200">Create an account</Link><span className="mx-2 text-slate-600" aria-hidden="true">·</span><Link href="/forgot-password" className="text-brand-300 hover:text-brand-200">Forgot password?</Link></>}
    >
      {loading ? <Spinner label="Checking your session…" /> : signedIn ? (
        <SignedInCard onOpen={() => router.push(next)} />
      ) : (
        <>
          <form onSubmit={submit} className="space-y-4" noValidate={false}>
            <Field label="E-mail">
              <input name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required maxLength={254} className={inputClass} />
            </Field>
            <PasswordFieldGroup label="Password">{(id) => <PasswordInput id={id} value={password} onChange={setPassword} autoComplete="current-password" />}</PasswordFieldGroup>
            {err && <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">{err}</div>}
            <Button type="submit" disabled={busy} className="w-full" aria-busy={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
          </form>
          <div className="my-5 flex items-center gap-3 text-xs uppercase tracking-wider text-slate-500" aria-hidden="true"><span className="h-px flex-1 bg-ink-700" />or<span className="h-px flex-1 bg-ink-700" /></div>
          <div className="space-y-2">
            <StartDemoButton label="Continue as guest demo" variant="secondary" className="w-full" />
            <p className="text-xs leading-relaxed text-slate-500">The guest account is shared by every visitor and uses an analyst role on simulated data. Nothing you do there is private.</p>
          </div>
        </>
      )}
    </AuthShell>
  );
}
