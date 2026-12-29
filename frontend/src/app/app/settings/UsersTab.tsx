"use client";
import { ShieldAlert } from "lucide-react";
import { useState } from "react";
import { Dialog } from "@/components/overlay/Dialog";
import { Badge, Button, Card, Empty, Spinner, Table, Td } from "@/components/ui";
import { ApiError, patch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtTime } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import { ROLES, ROLE_TEXT } from "./permissions";
import { LoadError } from "./shared";

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: string;
  is_active: boolean;
  is_demo: boolean;
  created_at: string | null;
  last_login_at: string | null;
}

type Change = { user: UserRow; role?: string; active?: boolean };

export function UsersTab() {
  const { user: me } = useAuth();
  const { data, error, loading, reload } = useFetch<UserRow[]>("/users");
  const [change, setChange] = useState<Change | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  function close() {
    if (busy) return;
    setChange(null);
    setErr(null);
  }
  async function apply() {
    if (!change) return;
    setBusy(true);
    setErr(null);
    try {
      await patch(`/users/${encodeURIComponent(change.user.id)}`, { ...(change.role !== undefined ? { role: change.role } : {}), ...(change.active !== undefined ? { is_active: change.active } : {}) });
      setFlash(change.role !== undefined ? `${change.user.email} is now ${change.role}.` : `${change.user.email} was ${change.active ? "reactivated" : "deactivated"}.`);
      setChange(null);
      reload();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Could not reach the server. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  }

  const demoWarn = change?.user.is_demo;
  return (
    <Card title="Users" subtitle="Changes take effect immediately and are written to the audit log. New registrations start as viewers." actions={<Button size="sm" variant="secondary" onClick={reload}>Refresh</Button>}>
      {flash && (
        <p role="status" className="mb-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">
          {flash}
        </p>
      )}
      {loading && !data ? (
        <Spinner />
      ) : error && !data ? (
        <LoadError error={error} retry={reload} what="the user list" />
      ) : !data || data.length === 0 ? (
        <Empty>No users yet.</Empty>
      ) : (
        <Table head={["User", "Role", "Status", "Last sign-in", "Created"]}>
          {data.map((u) => {
            const self = u.id === me?.id;
            return (
              <tr key={u.id}>
                <Td>
                  <div className="font-medium text-slate-100">
                    {u.name} {self && <Badge tone="brand">you</Badge>} {u.is_demo && <Badge tone="warn">guest demo</Badge>}
                  </div>
                  <div className="text-xs text-slate-400">{u.email}</div>
                </Td>
                <Td>
                  <select
                    aria-label={`Role of ${u.email}`}
                    value={u.role}
                    disabled={self}
                    title={self ? "Administrators cannot change their own role" : undefined}
                    onChange={(e) => e.target.value !== u.role && (setFlash(null), setChange({ user: u, role: e.target.value }))}
                    className="rounded-lg border border-ink-600 bg-ink-900 px-2 py-1 text-sm capitalize text-slate-100 disabled:opacity-60"
                  >
                    {[...ROLES, ...(ROLES.includes(u.role as (typeof ROLES)[number]) ? [] : [u.role])].map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </Td>
                <Td>
                  <div className="flex items-center gap-2">
                    {u.is_active ? <Badge tone="ok">active</Badge> : <Badge tone="bad">inactive</Badge>}
                    <Button size="sm" variant="ghost" disabled={self} title={self ? "Administrators cannot deactivate themselves" : undefined} onClick={() => (setFlash(null), setChange({ user: u, active: !u.is_active }))}>
                      {u.is_active ? "Deactivate" : "Reactivate"}
                    </Button>
                  </div>
                </Td>
                <Td className="whitespace-nowrap text-xs text-slate-300">{fmtTime(u.last_login_at, true)}</Td>
                <Td className="whitespace-nowrap text-xs text-slate-300">{fmtTime(u.created_at, true)}</Td>
              </tr>
            );
          })}
        </Table>
      )}

      <Dialog
        open={!!change}
        onClose={close}
        title={change?.role !== undefined ? "Change role?" : change?.active ? "Reactivate user?" : "Deactivate user?"}
        description={change ? `${change.user.name} (${change.user.email})` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button variant={change?.active === false ? "danger" : "primary"} onClick={apply} disabled={busy} data-autofocus>
              {busy ? "Saving…" : "Confirm"}
            </Button>
          </>
        }
      >
        {change && (
          <div className="space-y-3 text-sm text-slate-300">
            {change.role !== undefined ? (
              <>
                <p>
                  Change role from <b className="capitalize text-white">{change.user.role}</b> to <b className="capitalize text-white">{change.role}</b>.
                </p>
                <p className="text-xs text-slate-400">{change.role}: {ROLE_TEXT[change.role] ?? ""}</p>
              </>
            ) : change.active ? (
              <p>This user will be able to sign in again.</p>
            ) : (
              <p>This user will be signed out everywhere immediately and will not be able to sign in until reactivated.</p>
            )}
            {demoWarn && (
              <p className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                <ShieldAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" /> This is the shared guest demo account. Changing it affects every demo visitor.
              </p>
            )}
            {err && <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-rose-200">{err}</div>}
          </div>
        )}
      </Dialog>
    </Card>
  );
}
