import type { ReactNode } from "react";

/** Centered card used by login / register / password pages. Server-compatible. */
export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="bg-grid relative">
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-brand-500/5 via-transparent to-ink-950" aria-hidden="true" />
      <div className="relative mx-auto flex min-h-[calc(100vh-14rem)] max-w-md flex-col justify-center px-4 py-10 sm:py-14">
        <div className="rounded-2xl border border-ink-700/80 bg-ink-850/90 p-6 shadow-xl shadow-black/30 sm:p-7">
          <h1 className="text-xl font-semibold text-white">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{subtitle}</p>}
          <div className="mt-5">{children}</div>
        </div>
        {footer && <div className="mt-5 text-center text-sm text-slate-400">{footer}</div>}
        <p className="mt-6 text-center text-xs leading-relaxed text-slate-500">
          Demo environment: accounts live in a demonstration database and everything behind the login is simulated. Do not reuse a password you use anywhere else.
        </p>
      </div>
    </div>
  );
}
