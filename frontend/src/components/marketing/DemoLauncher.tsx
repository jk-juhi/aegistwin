"use client";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { StartDemoButton } from "./StartDemoButton";

/** Big call-to-action on /demo. If somebody is already signed in it offers to open the app and warns before replacing a real session. */
export function DemoLauncher() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const real = !loading && !!user && !user.is_demo;
  const guest = !loading && !!user && user.is_demo;
  return (
    <div className="rounded-2xl border border-brand-400/30 bg-gradient-to-br from-sky-500/10 to-violet-500/5 p-6 sm:p-8">
      <h2 className="text-xl font-semibold text-white">Start the guest demo</h2>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
        One click signs you in to the shared guest account (analyst role) and opens the dashboard. No e-mail, no password.
      </p>
      <div className="mt-5 flex flex-wrap items-start gap-3">
        <StartDemoButton size="md" label="Start guest demo" className="px-8 py-3.5 text-base" />
        {(real || guest) && <Button variant="secondary" onClick={() => router.push("/app/dashboard")} className="px-5 py-3 text-base">Open app{real ? ` as ${user?.name}` : " (guest session active)"}</Button>}
      </div>
      {real && <p className="mt-3 text-xs text-amber-200">You are signed in as {user?.name}. Starting the guest demo replaces that session in this browser.</p>}
      <p className="mt-4 text-xs leading-relaxed text-slate-400">
        <b className="text-slate-200">Guest data is shared and not private.</b> Every visitor uses the same account on the same simulated plant, so scenarios you launch and incidents you comment on can be seen by other guests. Never enter personal or confidential information. Guest launches are rate-limited per network address.
      </p>
    </div>
  );
}
