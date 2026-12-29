import Link from "next/link";
import { Logo } from "@/components/Logo";
import { LinkButton } from "@/components/ui";

export default function NotFound() {
  return (
    <main id="main" className="bg-grid flex min-h-screen flex-col items-center justify-center px-4 py-16 text-center">
      <Link href="/" aria-label="AEGISTWIN home"><Logo size={30} /></Link>
      <p className="mt-10 font-mono text-sm text-brand-300">404</p>
      <h1 className="mt-2 text-3xl font-semibold text-white sm:text-4xl">This page does not exist</h1>
      <p className="mt-3 max-w-md text-slate-400">The address may be mistyped or the page may have moved. Nothing here is simulated or hidden: it is simply not found.</p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <LinkButton href="/">Back to the home page</LinkButton>
        <LinkButton href="/demo" variant="secondary">Explore Live Demo</LinkButton>
        <LinkButton href="/documentation" variant="ghost">Documentation</LinkButton>
      </div>
    </main>
  );
}
