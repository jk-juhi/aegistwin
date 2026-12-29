"use client";
import { CheckCircle2, Lock } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Field, inputClass } from "@/components/ui";
import { ApiError, patch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ROLE_TEXT } from "./permissions";

export function ProfileTab() {
  const { user, refresh } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  if (!user) return null;
  const trimmed = name.trim();
  const dirty = trimmed !== user.name;
  const invalid = trimmed.length < 1 || trimmed.length > 120;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (user?.is_demo || invalid || !dirty || busy) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await patch("/auth/me", { name: trimmed });
      await refresh();
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach the server. Your name was not changed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Profile" subtitle="Your name is shown in the top bar and in audit entries. E-mail and role are managed by an administrator.">
      {user.is_demo && (
        <p className="mb-4 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
          <Lock size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
          You are in the shared guest demo, so profile changes are disabled. Register an account to edit your profile.
        </p>
      )}
      <form onSubmit={submit} className="max-w-md space-y-4" noValidate>
        <Field label="Name" hint={`${trimmed.length}/120 characters`}>
          <input className={inputClass} value={name} maxLength={120} onChange={(e) => { setName(e.target.value); setSaved(false); }} disabled={user.is_demo} autoComplete="name" aria-invalid={invalid ? true : undefined} />
        </Field>
        <Field label="E-mail">
          <input className={`${inputClass} opacity-70`} value={user.email} readOnly aria-readonly="true" />
        </Field>
        <div>
          <span className="mb-1 block text-sm text-slate-300">Role</span>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand" className="capitalize">{user.role}</Badge>
            {user.is_demo && <Badge tone="warn">guest demo</Badge>}
          </div>
          <p className="mt-1.5 text-xs text-slate-500">{ROLE_TEXT[user.role] ?? ""}</p>
        </div>
        {error && <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</div>}
        {saved && (
          <p role="status" className="flex items-center gap-2 text-sm text-emerald-300">
            <CheckCircle2 size={15} aria-hidden="true" /> Name updated.
          </p>
        )}
        <Button type="submit" disabled={user.is_demo || invalid || !dirty || busy}>
          {busy ? "Saving…" : "Save changes"}
        </Button>
      </form>
    </Card>
  );
}
