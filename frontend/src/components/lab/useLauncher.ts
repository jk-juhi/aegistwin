"use client";
import { useCallback, useState } from "react";
import { ApiError, post } from "@/lib/api";
import type { LaunchResp } from "./types";

/**
 * Launch state shared by the scenario cards and the guided demo. The concurrency limit is not published by the API, so we learn it
 * from the 429 it returns: once refused with N scenarios running, launching stays disabled until fewer than N are running.
 */
export function useLauncher(onLaunched: () => void) {
  const [pending, setPending] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [launched, setLaunched] = useState<Record<string, LaunchResp>>({});
  const [limitAt, setLimitAt] = useState<number | null>(null);
  const [limitMsg, setLimitMsg] = useState<string>("");

  const launch = useCallback(
    async (key: string, assetId: string | null, runningNow: number): Promise<LaunchResp | null> => {
      setPending(key);
      setErrors((e) => ({ ...e, [key]: "" }));
      try {
        const r = await post<LaunchResp>("/simulation/run", assetId ? { scenario: key, asset_id: assetId } : { scenario: key });
        setLaunched((l) => ({ ...l, [key]: r }));
        setLimitAt(null);
        onLaunched();
        return r;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (e instanceof ApiError && e.status === 429 && /too many scenarios/i.test(msg)) {
          setLimitAt(Math.max(1, runningNow));
          setLimitMsg(msg);
        }
        setErrors((x) => ({ ...x, [key]: msg }));
        return null;
      } finally {
        setPending(null);
      }
    },
    [onLaunched],
  );

  const limitReached = (running: number) => limitAt !== null && running >= limitAt;
  const clear = (key: string) => setErrors((e) => ({ ...e, [key]: "" }));
  return { pending, errors, launched, launch, limitReached, limitAt, limitMsg, clear };
}
export type Launcher = ReturnType<typeof useLauncher>;
