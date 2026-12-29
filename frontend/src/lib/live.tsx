"use client";
/**
 * Live data over WebSocket. Flow: POST /api/auth/ws-token (single-use) → open ws://…/ws?token=… → frames:
 *   hello | telemetry | security_event | alarm | incident | scenario
 * The provider keeps the latest telemetry frame, a rolling buffer per asset, recent alarms/events/incidents and reconnects with back-off.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { post } from "./api";
import { useAuth } from "./auth";

export interface FrameAsset {
  asset_id: string;
  status: string;
  maintenance_status: string;
  temperature_c: number;
  vibration_mms: number;
  pressure_bar: number;
  rpm: number;
  energy_kw: number;
  humidity_pct: number;
  torque_nm: number;
  tool_wear_min: number;
  warming_up: boolean;
  anomaly_score: number | null;
  alarm: boolean;
  failure_risk: number | null;
  risk_band: string | null;
}
export interface LiveScenario { id: string; key: string; asset_id: string | null; elapsed_s: number; duration_s: number }
export interface TelemetryFrame {
  type: "telemetry";
  ts: number;
  simulated: boolean;
  assets: FrameAsset[];
  /** decaying per-asset security level 0..1 (only assets with recent security events) */
  security: Record<string, number>;
  scenarios: LiveScenario[];
}
export interface LiveAlarm { type: "alarm"; state: "start" | "end"; asset_id: string; ts: number; peak: number; pattern?: string | null }
export type LiveMessage = { type: string; [k: string]: unknown };

export type LiveStatus = "idle" | "connecting" | "open" | "closed";

interface LiveState {
  status: LiveStatus;
  frame: TelemetryFrame | null;
  /** last N frames (oldest first) for sparklines */
  history: TelemetryFrame[];
  alarms: LiveAlarm[];
  messages: LiveMessage[]; // security_event / incident / scenario, newest first, capped
  lastMessageAt: number | null;
  /** subscribe to every raw message; returns an unsubscribe fn */
  subscribe: (fn: (m: LiveMessage) => void) => () => void;
}

const Ctx = createContext<LiveState | null>(null);
const HISTORY = 120;

function wsUrl(token: string): string {
  const env = process.env.NEXT_PUBLIC_WS_URL;
  let base: string;
  if (env) base = env;
  else if (typeof window !== "undefined" && window.location.port === "3000") base = `ws://${window.location.hostname}:8000/ws`; // dev: talk to the API directly
  else base = `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}/ws`;
  return `${base}?token=${encodeURIComponent(token)}`;
}

export function LiveProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [status, setStatus] = useState<LiveStatus>("idle");
  const [frame, setFrame] = useState<TelemetryFrame | null>(null);
  const [history, setHistory] = useState<TelemetryFrame[]>([]);
  const [alarms, setAlarms] = useState<LiveAlarm[]>([]);
  const [messages, setMessages] = useState<LiveMessage[]>([]);
  const [lastMessageAt, setLast] = useState<number | null>(null);
  const subs = useRef(new Set<(m: LiveMessage) => void>());

  const subscribe = useCallback((fn: (m: LiveMessage) => void) => {
    subs.current.add(fn);
    return () => {
      subs.current.delete(fn);
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setStatus("idle");
      return;
    }
    let stopped = false;
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;

    const connect = async () => {
      if (stopped) return;
      setStatus("connecting");
      try {
        const { token } = await post<{ token: string }>("/auth/ws-token");
        if (stopped) return;
        ws = new WebSocket(wsUrl(token));
        ws.onopen = () => {
          attempt = 0;
          setStatus("open");
        };
        ws.onmessage = (ev) => {
          let m: LiveMessage;
          try {
            m = JSON.parse(ev.data as string);
          } catch {
            return;
          }
          setLast(Date.now());
          if (m.type === "telemetry") {
            const f = m as unknown as TelemetryFrame;
            setFrame(f);
            setHistory((h) => (h.length >= HISTORY ? [...h.slice(h.length - HISTORY + 1), f] : [...h, f]));
          } else if (m.type === "alarm") {
            setAlarms((a) => [m as unknown as LiveAlarm, ...a].slice(0, 50));
          } else if (m.type !== "hello") {
            setMessages((x) => [m, ...x].slice(0, 100));
          }
          subs.current.forEach((fn) => fn(m));
        };
        ws.onclose = () => {
          setStatus("closed");
          if (!stopped) {
            attempt += 1;
            timer = setTimeout(connect, Math.min(15000, 1000 * 2 ** Math.min(attempt, 4)));
          }
        };
        ws.onerror = () => ws?.close();
      } catch {
        setStatus("closed");
        attempt += 1;
        timer = setTimeout(connect, Math.min(15000, 1000 * 2 ** Math.min(attempt, 4)));
      }
    };
    void connect();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      ws?.close();
    };
  }, [user]);

  const value = useMemo(() => ({ status, frame, history, alarms, messages, lastMessageAt, subscribe }), [status, frame, history, alarms, messages, lastMessageAt, subscribe]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLive(): LiveState {
  const c = useContext(Ctx);
  if (!c) throw new Error("useLive must be used inside <LiveProvider>");
  return c;
}
