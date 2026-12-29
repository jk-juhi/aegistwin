"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { trackUsage } from "@/lib/usage";

const SAME_PATH_MS = 30_000; // the same path is reported at most once per 30 s
const ANY_PATH_MS = 1_500; // and no more than one event per 1.5 s overall (backend allows 300/h per IP)

/** Posts a `page_view` usage event on route change. Throttled, non-blocking, silent on failure, honours Do-Not-Track. Renders nothing. */
export function UsageTracker() {
  const pathname = usePathname();
  const last = useRef<{ path: string; at: number; any: number }>({ path: "", at: 0, any: 0 });

  useEffect(() => {
    if (!pathname) return;
    const now = Date.now();
    const l = last.current;
    if (l.path === pathname && now - l.at < SAME_PATH_MS) return;
    if (now - l.any < ANY_PATH_MS) return;
    // Defer to idle time so tracking never competes with rendering of the new page.
    const run = () => {
      const t = Date.now();
      last.current = { path: pathname, at: t, any: t };
      trackUsage("page_view", pathname);
    };
    const w = window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (h: number) => void };
    if (w.requestIdleCallback) {
      const h = w.requestIdleCallback(run, { timeout: 3000 });
      return () => w.cancelIdleCallback?.(h);
    }
    const t = setTimeout(run, 500);
    return () => clearTimeout(t);
  }, [pathname]);

  return null;
}
