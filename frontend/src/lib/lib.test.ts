import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, getText } from "./api";
import { cn, fmtNum, fmtPct, fmtTime, SEVERITY_ORDER, sevClass, timeAgo, verdictLabel } from "./format";

describe("format helpers", () => {
  it("fmtNum handles missing and NaN values with a dash", () => {
    expect(fmtNum(null)).toBe("–");
    expect(fmtNum(undefined)).toBe("–");
    expect(fmtNum(Number.NaN)).toBe("–");
  });
  it("fmtNum rounds to the requested digits without trailing zeros", () => {
    expect(fmtNum(1234.5678, 1)).toBe("1,234.6");
    expect(fmtNum(2, 2)).toBe("2");
    expect(fmtNum(0.125, 2)).toBe("0.13");
  });
  it("fmtPct converts a fraction to a percentage", () => {
    expect(fmtPct(0.256)).toBe("26%");
    expect(fmtPct(0.256, 1)).toBe("25.6%");
    expect(fmtPct(null)).toBe("–");
  });
  it("fmtTime tolerates invalid input", () => {
    expect(fmtTime(null)).toBe("–");
    expect(fmtTime("not a date")).toBe("–");
    expect(fmtTime(1_700_000_000)).not.toBe("–");
  });
  it("timeAgo picks the right unit", () => {
    const now = Date.now() / 1000;
    expect(timeAgo(now - 5)).toMatch(/^\d+s ago$/);
    expect(timeAgo(now - 300)).toBe("5m ago");
    expect(timeAgo(now - 7200)).toBe("2h ago");
    expect(timeAgo(now - 3 * 86400)).toBe("3d ago");
    expect(timeAgo(undefined)).toBe("–");
  });
  it("cn joins only truthy class names", () => {
    expect(cn("a", false, null, undefined, "b")).toBe("a b");
  });
  it("every severity has a style and the order is ascending", () => {
    for (const s of SEVERITY_ORDER) expect(sevClass[s]).toBeTruthy();
    expect(SEVERITY_ORDER[0]).toBe("info");
    expect(SEVERITY_ORDER.at(-1)).toBe("critical");
  });
  it("verdict labels never claim certainty", () => {
    expect(verdictLabel.possible_security_incident).toMatch(/possible/i);
    expect(verdictLabel.inconclusive).toBe("Inconclusive");
  });
});

describe("api client", () => {
  afterEach(() => vi.unstubAllGlobals());

  function stubFetch(status: number, body: unknown, capture?: (url: string, init: RequestInit) => void) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        capture?.(url, init);
        const text = typeof body === "string" ? body : JSON.stringify(body);
        return new Response(status === 204 ? null : text, { status });
      }),
    );
  }

  it("GET carries no CSRF header and serialises the query, skipping empty values", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    stubFetch(200, { ok: true }, (url, init) => (seen = { url, init }));
    await api("/assets", { query: { a: 1, b: "", c: undefined, d: false } });
    expect(seen?.url).toBe("/api/assets?a=1&d=false");
    expect((seen?.init.headers as Record<string, string>)["X-Requested-With"]).toBeUndefined();
    expect(seen?.init.credentials).toBe("same-origin");
  });

  it("a body makes it a POST with the CSRF header and JSON content type", async () => {
    let seen: RequestInit | undefined;
    stubFetch(200, { ok: true }, (_u, init) => (seen = init));
    await api("/incidents", { body: { x: 1 } });
    expect(seen?.method).toBe("POST");
    const h = seen?.headers as Record<string, string>;
    expect(h["X-Requested-With"]).toBe("aegistwin");
    expect(h["Content-Type"]).toBe("application/json");
    expect(seen?.body).toBe('{"x":1}');
  });

  it("surfaces a string detail as the error message", async () => {
    stubFetch(409, { detail: "Gate failed" });
    await expect(api("/x")).rejects.toMatchObject({ status: 409, message: "Gate failed" });
  });

  it("flattens FastAPI validation errors", async () => {
    stubFetch(422, { detail: [{ loc: ["body", "email"], msg: "bad email" }, { loc: ["body", "password"], msg: "too short" }] });
    await expect(api("/auth/register", { body: {} })).rejects.toThrow("bad email; too short");
  });

  it("gives a friendly message for rate limiting and unknown failures", async () => {
    stubFetch(429, "");
    await expect(api("/x")).rejects.toThrow(/too many requests/i);
    stubFetch(500, "<html>boom</html>");
    const err = (await api("/x").catch((e: unknown) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toBe("Request failed (500)");
  });

  it("returns null for empty bodies", async () => {
    stubFetch(204, "");
    await expect(api("/x", { method: "DELETE" })).resolves.toBeNull();
  });

  it("getText returns the raw body and throws ApiError on failure", async () => {
    stubFetch(200, "# Report");
    await expect(getText("/incidents/1/report")).resolves.toBe("# Report");
    stubFetch(404, "");
    await expect(getText("/nope")).rejects.toBeInstanceOf(ApiError);
  });
});
