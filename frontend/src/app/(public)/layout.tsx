"use client";
import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { LinkButton } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/format";

const LINKS = [
  { href: "/product", label: "Product" },
  { href: "/solutions", label: "Solutions" },
  { href: "/industries", label: "Industries" },
  { href: "/technology", label: "Technology" },
  { href: "/demo", label: "Demo" },
  { href: "/documentation", label: "Documentation" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];

function Header() {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  const active = (href: string) => pathname === href || pathname.startsWith(href + "/");
  return (
    <header className="sticky top-0 z-30 border-b border-ink-700/60 bg-ink-950/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" aria-label="AEGISTWIN home" className="shrink-0"><Logo /></Link>
        <nav className="hidden items-center gap-5 text-sm lg:flex xl:gap-6" aria-label="Primary">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} aria-current={active(l.href) ? "page" : undefined} className={cn("transition-colors hover:text-white", active(l.href) ? "text-white" : "text-slate-300")}>{l.label}</Link>
          ))}
        </nav>
        <div className="hidden shrink-0 items-center gap-2 lg:flex">
          {!loading && user ? (
            <LinkButton href="/app/dashboard" size="sm">Open app</LinkButton>
          ) : (
            <>
              <LinkButton href="/login" variant="ghost" size="sm">Sign in</LinkButton>
              <LinkButton href="/demo" size="sm">Try the demo</LinkButton>
            </>
          )}
        </div>
        <button className="rounded p-2 text-slate-300 hover:bg-ink-800 lg:hidden" onClick={() => setOpen((o) => !o)} aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} aria-controls="public-mobile-nav">{open ? <X size={20} /> : <Menu size={20} />}</button>
      </div>
      {open && (
        <nav id="public-mobile-nav" className="max-h-[calc(100vh-4rem)] overflow-y-auto border-t border-ink-700/60 px-4 py-3 lg:hidden" aria-label="Mobile">
          <div className="grid gap-1">
            {LINKS.map((l) => <Link key={l.href} href={l.href} aria-current={active(l.href) ? "page" : undefined} className={cn("rounded px-3 py-2 hover:bg-ink-800", active(l.href) ? "bg-ink-800 text-white" : "text-slate-200")}>{l.label}</Link>)}
            <Link href={user ? "/app/dashboard" : "/login"} className="rounded px-3 py-2 font-medium text-brand-300 hover:bg-ink-800">{user ? "Open app" : "Sign in"}</Link>
          </div>
        </nav>
      )}
    </header>
  );
}

function Footer() {
  const col = "space-y-1.5";
  return (
    <footer className="mt-12 border-t border-ink-700/60 bg-ink-900">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 text-sm text-slate-400 sm:px-6 md:grid-cols-[2fr_1fr_1fr_1fr]">
        <div>
          <Logo size={24} />
          <p className="mt-3 max-w-md leading-relaxed">AI industrial intelligence that connects machine health and cyber risk. This is a demonstration environment: every machine, sensor reading and security event shown is <b className="text-amber-300">simulated</b> or replayed from public datasets. No real plant, customer or attacker is involved.</p>
        </div>
        <nav aria-label="Platform">
          <div className="mb-2 font-medium text-slate-200">Platform</div>
          <ul className={col}>{LINKS.slice(0, 4).map((l) => <li key={l.href}><Link href={l.href} className="hover:text-white">{l.label}</Link></li>)}</ul>
        </nav>
        <nav aria-label="Resources">
          <div className="mb-2 font-medium text-slate-200">Resources</div>
          <ul className={col}>
            <li><Link href="/demo" className="hover:text-white">Guest demo</Link></li>
            <li><Link href="/documentation" className="hover:text-white">Documentation</Link></li>
            <li><a href="/api/docs" target="_blank" rel="noreferrer noopener" className="hover:text-white">API reference (OpenAPI)</a></li>
            <li><Link href="/technology#limitations" className="hover:text-white">Limitations</Link></li>
          </ul>
        </nav>
        <nav aria-label="Project">
          <div className="mb-2 font-medium text-slate-200">Project</div>
          <ul className={col}>
            <li><Link href="/about" className="hover:text-white">About</Link></li>
            <li><Link href="/contact" className="hover:text-white">Contact</Link></li>
            <li><Link href="/login" className="hover:text-white">Sign in</Link></li>
            <li><Link href="/register" className="hover:text-white">Create account</Link></li>
          </ul>
        </nav>
      </div>
      <div className="border-t border-ink-700/60 px-4 py-4 text-center text-xs text-slate-500">AEGISTWIN · Demonstration software, not for operational or safety use.</div>
    </footer>
  );
}

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main id="main" className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}
