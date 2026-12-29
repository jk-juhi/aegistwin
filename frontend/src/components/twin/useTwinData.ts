"use client";
// Data for the digital twin: static topology (+ slow REST snapshot), open incidents and the asset sets they affect, scenario display names.
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiError, get } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useFetch } from "@/lib/hooks";
import { useLive } from "@/lib/live";
import { OPEN_INCIDENT_STATUSES, type IncidentAffect, type IncidentSummary, type TwinAsset, type TwinLink } from "./model";

interface TopologyPayload { assets: TwinAsset[]; links: TwinLink[]; simulated: boolean }

/** Keeps the same array identity while the static fields (id, position, kind, zone, profile, links) are unchanged, so the 3D scene is not rebuilt on every poll. */
function useStable<T>(value: T, sig: string): T {
  const ref = useRef<{ sig: string; value: T }>({ sig, value });
  if (ref.current.sig !== sig) ref.current = { sig, value };
  return ref.current.value;
}

export function useTopology() {
  const q = useFetch<TopologyPayload>("/topology", undefined, { intervalMs: 5000 });
  const raw = q.data;
  const assets = useMemo(() => (raw ? [...raw.assets].sort((a, b) => a.zone.localeCompare(b.zone) || a.id.localeCompare(b.id)) : []), [raw]);
  const sig = (raw?.assets ?? []).map((a) => `${a.id}|${a.kind}|${a.zone}|${a.profile}|${a.pos.join(",")}|${a.name}`).sort().join(";");
  const lsig = (raw?.links ?? []).map((l) => `${l.source}>${l.target}:${l.relation}`).join(";");
  const staticAssets = useStable(assets, sig);
  const links = useStable(raw?.links ?? [], lsig);
  return { ...q, assets, staticAssets, links };
}

/** Open incidents (open / investigating / contained) and, when the role may read incident detail, the assets each one affects. Degrades to the primary asset. */
export function useIncidentAssets() {
  const { can } = useAuth();
  const { subscribe } = useLive();
  const q = useFetch<{ incidents: IncidentSummary[]; detail_access: boolean }>("/incidents", { limit: 50 }, { intervalMs: 10000 });
  const reload = q.reload;
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = subscribe((m) => {
      if (m.type === "incident") {
        if (t) clearTimeout(t);
        t = setTimeout(reload, 800);
      }
    });
    return () => {
      off();
      if (t) clearTimeout(t);
    };
  }, [subscribe, reload]);

  const open = useMemo(() => (q.data?.incidents ?? []).filter((i) => OPEN_INCIDENT_STATUSES.includes(i.status)).slice(0, 8), [q.data]);
  const detail = !!q.data?.detail_access && can("read:incidents");
  const [affected, setAffected] = useState<Record<string, string[]>>({});
  const cache = useRef(new Map<string, string>()); // incident id -> updated_at we fetched detail for
  useEffect(() => {
    if (!detail) return;
    const ac = new AbortController();
    (async () => {
      for (const i of open) {
        const stamp = String(i.updated_at ?? "");
        if (cache.current.get(i.id) === stamp) continue;
        try {
          const d = await get<{ report?: { affected_assets?: string[] } }>(`/incidents/${encodeURIComponent(i.id)}`, undefined, ac.signal);
          if (ac.signal.aborted) return;
          cache.current.set(i.id, stamp);
          const list = d.report?.affected_assets;
          if (Array.isArray(list)) setAffected((p) => ({ ...p, [i.id]: list }));
        } catch (e) {
          if (ac.signal.aborted || (e instanceof ApiError && e.status === 403)) return;
        }
      }
    })();
    return () => ac.abort();
  }, [open, detail]);

  const incidents: IncidentAffect[] = useMemo(
    () => open.map((i) => ({ id: i.id, title: i.title, status: i.status, severity: i.severity, assets: [...new Set([...(i.primary_asset_id ? [i.primary_asset_id] : []), ...(affected[i.id] ?? [])])] })),
    [open, affected],
  );
  return { incidents, loading: q.loading, error: q.error, forbidden: q.error instanceof ApiError && q.error.status === 403, detail };
}

export function useScenarioNames() {
  const [names, setNames] = useState<Record<string, { name: string; category: string }>>({});
  useEffect(() => {
    const ac = new AbortController();
    get<{ scenarios: { key: string; name: string; category: string }[] }>("/simulation/scenarios", undefined, ac.signal)
      .then((r) => setNames(Object.fromEntries(r.scenarios.map((s) => [s.key, { name: s.name, category: s.category }]))))
      .catch(() => undefined);
    return () => ac.abort();
  }, []);
  return names;
}
