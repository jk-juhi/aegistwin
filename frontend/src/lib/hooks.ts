"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { get } from "./api";

export interface FetchState<T> {
  data: T | null;
  error: Error | null;
  loading: boolean;
  reload: () => void;
}

/** GET helper with optional polling. Keeps the last good data visible while refreshing; aborts on unmount / path change. */
export function useFetch<T>(path: string | null, query?: Record<string, string | number | boolean | undefined | null>, opts: { intervalMs?: number } = {}): FetchState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(path !== null);
  const [tick, setTick] = useState(0);
  const qkey = JSON.stringify(query ?? {});
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const first = useRef(true);

  useEffect(() => {
    if (path === null) return;
    const ac = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async () => {
      try {
        const r = await get<T>(path, JSON.parse(qkey), ac.signal);
        if (ac.signal.aborted) return;
        setData(r);
        setError(null);
      } catch (e) {
        if (ac.signal.aborted) return;
        setError(e instanceof Error ? e : new Error(String(e)));
      } finally {
        if (!ac.signal.aborted) {
          setLoading(false);
          if (opts.intervalMs) timer = setTimeout(run, opts.intervalMs);
        }
      }
    };
    if (first.current) first.current = false;
    else setLoading(true);
    void run();
    return () => {
      ac.abort();
      if (timer) clearTimeout(timer);
    };
  }, [path, qkey, tick, opts.intervalMs]);

  return { data, error, loading, reload };
}
