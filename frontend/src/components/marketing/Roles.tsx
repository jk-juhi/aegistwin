import { Check, Minus } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/format";
import { PERMISSIONS, ROLE_SUMMARY, ROLES, type Role } from "./content";

const TONE: Record<Role, "slate" | "brand" | "sec" | "warn"> = { viewer: "slate", engineer: "brand", analyst: "sec", admin: "warn" };

export function RoleCards() {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {ROLE_SUMMARY.map((r) => (
        <li key={r.role} className="rounded-xl border border-ink-700/70 bg-ink-850/80 p-4">
          <div className="flex items-center justify-between gap-2">
            <Badge tone={TONE[r.role]} className="text-xs capitalize">{r.role}</Badge>
          </div>
          <p className="mt-2 text-xs text-slate-500">{r.who}</p>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">{r.can}</p>
        </li>
      ))}
    </ul>
  );
}

export function PermissionMatrix() {
  return (
    <div className="overflow-x-auto rounded-xl border border-ink-700/70">
      <table className="w-full min-w-[40rem] text-left text-sm">
        <caption className="sr-only">Which role holds which permission</caption>
        <thead className="bg-ink-850 text-xs uppercase tracking-wider text-slate-400">
          <tr>
            <th scope="col" className="px-3 py-2.5 font-medium">Permission</th>
            <th scope="col" className="px-3 py-2.5 font-medium">Grants</th>
            {ROLES.map((r) => <th key={r} scope="col" className="px-3 py-2.5 text-center font-medium">{r}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-700/60 bg-ink-900/40">
          {PERMISSIONS.map((p) => (
            <tr key={p.perm}>
              <th scope="row" className="whitespace-nowrap px-3 py-2.5 text-left font-mono text-xs font-normal text-brand-300">{p.perm}</th>
              <td className="px-3 py-2.5 text-slate-300">{p.what}</td>
              {ROLES.map((r) => {
                const yes = p.roles.includes(r);
                return (
                  <td key={r} className="px-3 py-2.5 text-center">
                    {yes ? <Check size={16} className={cn("mx-auto text-emerald-300")} aria-label="yes" /> : <Minus size={16} className="mx-auto text-slate-600" aria-label="no" />}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
