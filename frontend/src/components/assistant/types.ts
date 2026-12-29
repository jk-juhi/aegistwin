// Payload types for GET /api/assistant/status and POST /api/assistant/chat (see backend/src/aegistwin/assistant/api.py).
export type AssistantMode = "llm" | "rules";

export interface AssistantStatus {
  mode: AssistantMode;
  llm_configured: boolean;
  model: string | null;
  reason: string | null;
  tools: string[];
  suggestions: string[];
  disclosure: string;
  privacy: string | null;
}

export interface AnswerSource {
  id: string; // S1, S2, …
  kind: string;
  ref: string;
  title: string;
  link: string | null;
  origin: "live_data" | "model_output" | "document" | string;
  cited: boolean;
}

export interface ToolUse {
  name: string;
  args: Record<string, unknown>;
  ok: boolean;
  ms: number;
}

export interface ChatResponse {
  mode: AssistantMode;
  model: string;
  answer: string;
  sources: AnswerSource[];
  tools_used: ToolUse[];
  grounded: boolean;
  notice: string | null;
  fallback_reason: string | null;
  invalid_citations_removed: number;
  usage: { input_tokens?: number; output_tokens?: number; tool_rounds?: number } | null;
  disclosure: string;
  privacy: string | null;
}

export type ErrorKind = "rate_limit" | "forbidden" | "auth" | "network" | "other";

export type ChatMsg =
  | { id: string; role: "user"; content: string; ts: number }
  | { id: string; role: "assistant"; content: string; ts: number; res: ChatResponse }
  | { id: string; role: "error"; ts: number; kind: ErrorKind; title: string; detail: string };

export const MAX_MESSAGE = 2000; // backend ChatIn.message max_length
export const MAX_HISTORY_TURNS = 10; // the backend only uses the last 10 turns
export const MAX_TURN_CHARS = 4000; // backend Turn.content max_length

/** Context sent as the API's `page` field (must match ^/[A-Za-z0-9_\-./?=&%#]*$, ≤ 200 chars). */
export const PAGE_PATTERN = /^\/[A-Za-z0-9_\-./?=&%#]*$/;
