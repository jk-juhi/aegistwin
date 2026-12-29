"use client";
import { Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export function demoErrorText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 429) return "Too many demo launches from this network. Please wait a few minutes and try again.";
    if (e.status === 404) return "The guest demo is switched off on this deployment.";
    if (e.status === 503) return "The demo account is not provisioned yet. Please try again shortly.";
    return e.message;
  }
  return e instanceof Error ? `Could not reach the server: ${e.message}` : "Something went wrong.";
}

/** Starts the shared guest session (POST /api/auth/demo) and opens the app dashboard. */
export function StartDemoButton({ label = "Start guest demo", variant = "primary", size = "md", className, showError = true }: { label?: string; variant?: "primary" | "secondary" | "ghost"; size?: "sm" | "md"; className?: string; showError?: boolean }) {
  const { startDemo } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setErr(null);
    try {
      await startDemo();
      router.push("/app/dashboard");
    } catch (e) {
      setErr(demoErrorText(e));
      setBusy(false);
    }
  };
  return (
    <span className="inline-flex flex-col items-start gap-2">
      <Button variant={variant} size={size} onClick={go} disabled={busy} aria-busy={busy} className={className}>
        <Play size={size === "sm" ? 13 : 16} aria-hidden="true" /> {busy ? "Starting demo…" : label}
      </Button>
      {showError && err && <span role="alert" className="max-w-md text-sm text-rose-300">{err}</span>}
    </span>
  );
}
