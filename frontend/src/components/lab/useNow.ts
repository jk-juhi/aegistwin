"use client";
import { useEffect, useState } from "react";

/** Current time in epoch seconds, refreshed every `ms`. */
export function useNow(ms = 1000): number {
  const [n, setN] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const t = setInterval(() => setN(Date.now() / 1000), ms);
    return () => clearInterval(t);
  }, [ms]);
  return n;
}
