"use client";
import { SearchX } from "lucide-react";
import { useParams } from "next/navigation";
import { useMemo } from "react";
import { QueryError } from "@/components/dashboard/common";
import { isMachineKind, isNotFound, mergeAsset } from "@/components/dashboard/fleet";
import { BackLink, MachineView, OtherView, type Names } from "@/components/dashboard/machine/AssetViews";
import type { AssetDetail } from "@/components/dashboard/machine/shared";
import { LinkButton, Spinner } from "@/components/ui";
import { useFetch } from "@/lib/hooks";
import { useLive } from "@/lib/live";
import type { AssetSummary } from "@/lib/types";

function AssetDetailView({ id }: { id: string }) {
  const { frame, status } = useLive();
  const online = status === "open";
  const { data, error, loading, reload } = useFetch<AssetDetail>(`/assets/${encodeURIComponent(id)}`, undefined, { intervalMs: online ? 4000 : 2500 });
  const all = useFetch<{ assets: AssetSummary[] }>("/assets");
  const names: Names = useMemo(() => new Map((all.data?.assets ?? []).map((x) => [x.id, { name: x.name, kind: x.kind }])), [all.data]);

  const merged = useMemo(() => {
    if (!data) return null;
    return mergeAsset(data, frame?.assets.find((x) => x.asset_id === id), frame?.security?.[id], online);
  }, [data, frame, id, online]);

  if (loading && !data) {
    return (
      <div>
        <BackLink />
        <Spinner label="Loading asset…" />
      </div>
    );
  }
  if (!data || !merged) {
    return (
      <div>
        <BackLink />
        {error && isNotFound(error) ? (
          <div className="mx-auto mt-6 max-w-lg rounded-xl border border-ink-700/70 bg-ink-850/80 p-8 text-center">
            <SearchX size={32} className="mx-auto text-slate-500" aria-hidden="true" />
            <h1 className="mt-3 text-lg font-semibold text-white">Asset not found</h1>
            <p className="mt-1 text-sm text-slate-400">
              There is no asset with the ID <span className="font-mono text-slate-200">{id}</span> in this simulated factory. It may have been mistyped, or the link is outdated.
            </p>
            <div className="mt-4"><LinkButton href="/app/machines" variant="secondary">Back to all machines &amp; assets</LinkButton></div>
          </div>
        ) : (
          <QueryError error={error ?? new Error("No data")} what="this asset" retry={reload} />
        )}
      </div>
    );
  }
  const pollError = !!error;
  return isMachineKind(data.kind) ? (
    <MachineView a={merged} d={data} names={names} online={online} status={status} reload={reload} pollError={pollError} />
  ) : (
    <OtherView a={merged} d={data} names={names} online={online} status={status} pollError={pollError} />
  );
}

export default function AssetPage() {
  const params = useParams<{ id: string }>();
  let id = params.id ?? "";
  try {
    id = decodeURIComponent(id);
  } catch {
    /* keep raw id */
  }
  // key = remount on navigation between assets so no state / data of the previous asset leaks into the next one
  return <AssetDetailView key={id} id={id} />;
}
