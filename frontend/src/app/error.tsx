"use client";
import Link from "next/link";
import { useEffect } from "react";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui";

// Next 16 passes `retry` (re-fetch and re-render the segment); `reset` is kept as a fallback for older runtimes.
export default function ErrorPage({ error, retry, reset }: { error: unknown; retry?: () => void; reset?: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = error instanceof Error && "digest" in error ? String((error as Error & { digest?: string }).digest ?? "") : "";
  return (
    <main id="main" className="bg-grid flex min-h-screen flex-col items-center justify-center px-4 py-16 text-center">
      <Link href="/" aria-label="AEGISTWIN home"><Logo size={30} /></Link>
      <h1 role="alert" className="mt-10 text-3xl font-semibold text-white">Something went wrong</h1>
      <p className="mt-3 max-w-md text-slate-400">An unexpected error stopped this page from loading. Trying again often helps; if it keeps happening, the server may be restarting.</p>
      {digest && <p className="mt-2 font-mono text-xs text-slate-500">Reference: {digest}</p>}
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Button onClick={() => (retry ?? reset)?.()}>Try again</Button>
        <Link href="/" className="inline-flex items-center justify-center rounded-lg border border-ink-600 bg-ink-800 px-4 py-2 text-sm font-medium text-slate-100 transition hover:bg-ink-700">Home page</Link>
      </div>
    </main>
  );
}
