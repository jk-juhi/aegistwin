// Server-compatible layout primitives for the public (marketing / docs) pages. No hooks, no browser APIs.
import { Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/format";

export function Container({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mx-auto w-full max-w-7xl px-4 sm:px-6", className)}>{children}</div>;
}

export function Eyebrow({ children, tone = "brand", className }: { children: ReactNode; tone?: "brand" | "ops" | "sec" | "ok"; className?: string }) {
  const c = { brand: "text-brand-300", ops: "text-amber-300", sec: "text-violet-300", ok: "text-emerald-300" }[tone];
  return <p className={cn("text-xs font-semibold uppercase tracking-[0.18em]", c, className)}>{children}</p>;
}

/** A page section with an accessible heading (h2). `id` doubles as the anchor target. */
export function Section({ id, eyebrow, title, lede, children, className, tone = "brand", narrow = false }: {
  id?: string; eyebrow?: ReactNode; title: ReactNode; lede?: ReactNode; children?: ReactNode; className?: string; tone?: "brand" | "ops" | "sec" | "ok"; narrow?: boolean;
}) {
  const hid = id ? `${id}-h` : undefined;
  return (
    <section id={id} aria-labelledby={hid} className={cn("scroll-mt-20 py-12 sm:py-16", className)}>
      <Container className={narrow ? "max-w-4xl" : undefined}>
        <header className="mb-8 max-w-3xl">
          {eyebrow && <Eyebrow tone={tone}>{eyebrow}</Eyebrow>}
          <h2 id={hid} className="mt-2 text-2xl font-semibold tracking-tight text-white sm:text-3xl">{title}</h2>
          {lede && <p className="mt-3 leading-relaxed text-slate-400">{lede}</p>}
        </header>
        {children}
      </Container>
    </section>
  );
}

/** Hero for inner pages: exactly one h1 per page. */
export function PageHero({ eyebrow, title, lede, actions, children, tone = "brand" }: { eyebrow?: ReactNode; title: ReactNode; lede?: ReactNode; actions?: ReactNode; children?: ReactNode; tone?: "brand" | "ops" | "sec" | "ok" }) {
  return (
    <div className="bg-grid relative border-b border-ink-700/50">
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-brand-500/5 via-transparent to-ink-950" aria-hidden="true" />
      <Container className="relative py-12 sm:py-16">
        {eyebrow && <Eyebrow tone={tone}>{eyebrow}</Eyebrow>}
        <h1 className="mt-2 max-w-4xl text-3xl font-semibold tracking-tight text-white sm:text-4xl lg:text-5xl">{title}</h1>
        {lede && <p className="mt-4 max-w-3xl text-base leading-relaxed text-slate-300 sm:text-lg">{lede}</p>}
        {actions && <div className="mt-6 flex flex-wrap items-center gap-3">{actions}</div>}
        {children}
      </Container>
    </div>
  );
}

/** Highlighted note. `honest` is the amber "this is simulated / limitation" tone used throughout. */
export function Callout({ tone = "honest", title, children, className }: { tone?: "honest" | "info" | "bad"; title?: ReactNode; children: ReactNode; className?: string }) {
  const t = {
    honest: "border-amber-400/30 bg-amber-400/5 text-amber-100",
    info: "border-sky-400/30 bg-sky-400/5 text-sky-100",
    bad: "border-rose-400/30 bg-rose-400/5 text-rose-100",
  }[tone];
  const Icon = tone === "info" ? Info : TriangleAlert;
  const ic = { honest: "text-amber-300", info: "text-sky-300", bad: "text-rose-300" }[tone];
  return (
    <div role="note" className={cn("flex gap-3 rounded-xl border p-4 text-sm leading-relaxed", t, className)}>
      <Icon size={18} className={cn("mt-0.5 shrink-0", ic)} aria-hidden="true" />
      <div>
        {title && <div className="mb-1 font-semibold text-white">{title}</div>}
        <div className="text-slate-300 [&_b]:text-white [&_code]:rounded [&_code]:bg-ink-800 [&_code]:px-1 [&_code]:font-mono [&_code]:text-[0.85em]">{children}</div>
      </div>
    </div>
  );
}

export function IconCard({ icon, title, children, tone = "brand", className, as: H = "h3" }: { icon?: ReactNode; title: ReactNode; children?: ReactNode; tone?: "brand" | "ops" | "sec" | "ok" | "slate"; className?: string; as?: "h3" | "h4" }) {
  const ring = { brand: "text-brand-300 bg-brand-500/10 ring-brand-400/25", ops: "text-amber-300 bg-amber-400/10 ring-amber-400/25", sec: "text-violet-300 bg-violet-400/10 ring-violet-400/25", ok: "text-emerald-300 bg-emerald-400/10 ring-emerald-400/25", slate: "text-slate-300 bg-slate-500/10 ring-slate-400/20" }[tone];
  return (
    <div className={cn("rounded-xl border border-ink-700/70 bg-ink-850/80 p-5", className)}>
      {icon && <div className={cn("mb-3 inline-flex h-9 w-9 items-center justify-center rounded-lg ring-1 ring-inset", ring)} aria-hidden="true">{icon}</div>}
      <H className="text-base font-semibold text-white">{title}</H>
      {children && <div className="mt-2 space-y-2 text-sm leading-relaxed text-slate-400">{children}</div>}
    </div>
  );
}

/** Bullet list with check/dot markers, compact. */
export function Bullets({ items, tone = "brand", className }: { items: ReactNode[]; tone?: "brand" | "ok" | "bad" | "ops" | "sec" | "slate"; className?: string }) {
  const dot = { brand: "bg-brand-400", ok: "bg-emerald-400", bad: "bg-rose-400", ops: "bg-amber-400", sec: "bg-violet-400", slate: "bg-slate-500" }[tone];
  return (
    <ul className={cn("space-y-2 text-sm leading-relaxed text-slate-300", className)}>
      {items.map((it, i) => (
        <li key={i} className="flex gap-2.5">
          <span className={cn("mt-2 h-1.5 w-1.5 shrink-0 rounded-full", dot)} aria-hidden="true" />
          <span className="min-w-0">{it}</span>
        </li>
      ))}
    </ul>
  );
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <code className={cn("rounded bg-ink-800 px-1.5 py-0.5 font-mono text-[0.85em] text-brand-300", className)}>{children}</code>;
}

/** Preformatted block (formulas, curl examples). Scrolls horizontally on narrow screens. */
export function CodeBlock({ children, label }: { children: string; label?: string }) {
  return (
    <figure className="rounded-xl border border-ink-700/70 bg-ink-900">
      {label && <figcaption className="border-b border-ink-700/60 px-4 py-2 text-xs uppercase tracking-wider text-slate-500">{label}</figcaption>}
      <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed text-slate-200"><code>{children}</code></pre>
    </figure>
  );
}

/** Numbered step list for walkthroughs. */
export function Steps({ items }: { items: { title: ReactNode; body: ReactNode; tag?: ReactNode }[] }) {
  return (
    <ol className="relative space-y-5 border-l border-ink-700 pl-6">
      {items.map((s, i) => (
        <li key={i} className="relative">
          <span className="absolute -left-[37px] flex h-7 w-7 items-center justify-center rounded-full border border-ink-600 bg-ink-800 text-xs font-semibold text-brand-300" aria-hidden="true">{i + 1}</span>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-white">{s.title}</h3>
            {s.tag}
          </div>
          <div className="mt-1 text-sm leading-relaxed text-slate-400">{s.body}</div>
        </li>
      ))}
    </ol>
  );
}

/** Responsive table wrapper for static data tables (use inside docs pages). */
export function DataTable({ head, rows, caption, className }: { head: ReactNode[]; rows: ReactNode[][]; caption?: string; className?: string }) {
  return (
    <div className={cn("overflow-x-auto rounded-xl border border-ink-700/70", className)}>
      <table className="w-full min-w-[34rem] text-left text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead className="bg-ink-850 text-xs uppercase tracking-wider text-slate-400">
          <tr>{head.map((h, i) => <th key={i} scope="col" className="px-3 py-2.5 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-ink-700/60 bg-ink-900/40">
          {rows.map((r, i) => (
            <tr key={i} className="align-top">
              {r.map((c, j) => <td key={j} className={cn("px-3 py-2.5 text-slate-300", j === 0 && "font-medium text-slate-100")}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
