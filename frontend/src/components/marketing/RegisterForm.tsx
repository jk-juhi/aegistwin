"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Field, inputClass, Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { AuthShell } from "./AuthShell";
import { authErrorText, SignedInCard } from "./LoginForm";
import { PasswordFieldGroup, PasswordInput, PasswordPolicy, passwordOk } from "./PasswordField";

export function RegisterForm() {
  const { user, loading, register } = useAuth();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const canSubmit = name.trim().length > 0 && email.includes("@") && passwordOk(password) && !busy;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setErr(null);
    try {
      await register(name.trim(), email.trim(), password);
      setLeaving(true);
      router.push("/app/dashboard");
    } catch (e2) {
      setErr(authErrorText(e2));
      setBusy(false);
    }
  };
  const signedIn = !loading && !!user && !leaving;
  return (
    <AuthShell
      title="Create an account"
      subtitle="Self-registered accounts get the viewer role: operational dashboards and incident summaries only. An administrator can grant more."
      footer={<>Already registered? <Link href="/login" className="text-brand-300 hover:text-brand-200">Sign in</Link></>}
    >
      {loading ? <Spinner label="Checking your session…" /> : signedIn ? (
        <SignedInCard onOpen={() => router.push("/app/dashboard")} />
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Name"><input name="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required maxLength={120} className={inputClass} /></Field>
          <Field label="E-mail"><input name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required maxLength={254} className={inputClass} /></Field>
          <div>
            <PasswordFieldGroup label="Password">{(id) => <PasswordInput id={id} value={password} onChange={setPassword} autoComplete="new-password" describedBy="pw-policy" />}</PasswordFieldGroup>
            <PasswordPolicy password={password} id="pw-policy" />
          </div>
          {err && <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">{err}</div>}
          <Button type="submit" disabled={!canSubmit} className="w-full" aria-busy={busy}>{busy ? "Creating account…" : "Create viewer account"}</Button>
          <p className="text-xs leading-relaxed text-slate-500">Registration is rate-limited per network address. Passwords are stored as bcrypt hashes; the server re-checks the policy above.</p>
        </form>
      )}
    </AuthShell>
  );
}
