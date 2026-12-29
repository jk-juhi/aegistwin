"use client";
import { Check, Eye, EyeOff, X } from "lucide-react";
import { useId, useState } from "react";
import { inputClass } from "@/components/ui";
import { cn } from "@/lib/format";

// Mirrors backend/src/aegistwin/core/security.py: password_problems(). The server is authoritative and re-checks everything.
export const PASSWORD_MIN_LEN = 10;
const COMMON = ["password123", "1234567890", "qwerty12345", "aegistwin123"];
export function passwordChecks(pw: string): { id: string; label: string; ok: boolean }[] {
  return [
    { id: "len", label: `At least ${PASSWORD_MIN_LEN} characters`, ok: pw.length >= PASSWORD_MIN_LEN },
    { id: "mix", label: "A mix of letters and digits", ok: /[A-Za-z]/.test(pw) && /\d/.test(pw) },
    { id: "common", label: "Not a commonly used password", ok: pw.length > 0 && !COMMON.includes(pw.toLowerCase()) },
  ];
}
export const passwordOk = (pw: string) => passwordChecks(pw).every((c) => c.ok);

export function PasswordInput({ value, onChange, autoComplete, id, required = true, describedBy, name = "password" }: { value: string; onChange: (v: string) => void; autoComplete: string; id?: string; required?: boolean; describedBy?: string; name?: string }) {
  const [show, setShow] = useState(false);
  return (
    <span className="relative block">
      <input id={id} name={name} type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required={required} maxLength={200} aria-describedby={describedBy} className={cn(inputClass, "pr-10")} />
      <button type="button" onClick={() => setShow((s) => !s)} aria-pressed={show} aria-label={show ? "Hide password" : "Show password"} className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-400 hover:text-white">
        {show ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
      </button>
    </span>
  );
}

/** Live checklist of the backend password policy. Colour is never the only signal: each row carries an icon and a text state. */
export function PasswordPolicy({ password, id }: { password: string; id?: string }) {
  const checks = passwordChecks(password);
  return (
    <ul id={id} className="mt-2 space-y-1 text-xs" aria-label="Password requirements">
      {checks.map((c) => (
        <li key={c.id} className={cn("flex items-center gap-2", c.ok ? "text-emerald-300" : "text-slate-400")}>
          {c.ok ? <Check size={13} aria-hidden="true" /> : <X size={13} aria-hidden="true" />}
          <span>{c.label}</span>
          <span className="sr-only">{c.ok ? "– met" : "– not met yet"}</span>
        </li>
      ))}
    </ul>
  );
}

/** Wrapper that keeps the label association explicit (the shared <Field> wraps with <label>, which is awkward around the show/hide button). */
export function PasswordFieldGroup({ label, children }: { label: string; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div className="text-sm">
      <label htmlFor={id} className="mb-1 block text-slate-300">{label}</label>
      {children(id)}
    </div>
  );
}
