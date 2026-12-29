// Privacy-preserving usage events (POST /api/usage). A random per-browser id is kept in localStorage; no cookie, no IP, no user agent is stored by the backend.
// Everything here is fire-and-forget: it never throws, never blocks the UI and stays silent on failure. Honours Do-Not-Track.
export type UsageEvent = "page_view" | "demo_launched" | "tour_started" | "tour_completed" | "scenario_started" | "report_viewed" | "assistant_question";

const ID_KEY = "aegis.anon";

function anonId(): string | null {
  try {
    let id = window.localStorage.getItem(ID_KEY);
    if (!id || !/^[A-Za-z0-9-]{8,36}$/.test(id)) {
      id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
      window.localStorage.setItem(ID_KEY, id);
    }
    return id;
  } catch {
    return null; // storage blocked: skip analytics rather than invent an id per call
  }
}

export function trackingDisabled(): boolean {
  if (typeof window === "undefined") return true;
  const dnt = navigator.doNotTrack ?? (window as unknown as { doNotTrack?: string }).doNotTrack;
  return dnt === "1" || dnt === "yes";
}

export function trackUsage(event: UsageEvent, path?: string): void {
  try {
    if (trackingDisabled()) return;
    const id = anonId();
    if (!id) return;
    void fetch("/api/usage", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Requested-With": "aegistwin" },
      body: JSON.stringify({ anon_id: id, event, path: path ? path.slice(0, 200) : undefined }),
      keepalive: true,
      credentials: "same-origin",
    }).catch(() => undefined);
  } catch {
    /* analytics must never break the app */
  }
}
