import { expect, type Page, type APIRequestContext } from "@playwright/test";

/** Collects uncaught page errors and failed (5xx) API responses so every test can assert a clean run. */
export function watchProblems(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("response", (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith("/api/") && r.status() >= 500) problems.push(`${r.status()} ${r.request().method()} ${u.pathname}`);
  });
  return problems;
}

/** Start the one-click guest session through the public demo page. */
export async function startGuestDemo(page: Page) {
  await page.goto("/demo");
  await page.getByRole("button", { name: /start guest demo/i }).click();
  await expect(page).toHaveURL(/\/app\/dashboard/, { timeout: 30_000 });
}

export const GUEST_STATE = "e2e/.auth/guest.json";

export function uniqueEmail(prefix = "e2e") {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}@example.com`;
}

export const PASSWORD = "E2e-Test-Password-2026";

/** Register a fresh viewer through the UI form. */
export async function registerViewer(page: Page, email = uniqueEmail("viewer")) {
  await page.goto("/register");
  await page.getByLabel(/name/i).first().fill("E2E Viewer");
  await page.getByLabel(/e-?mail/i).fill(email);
  await page.getByLabel(/^password/i).first().fill(PASSWORD);
  await page.getByRole("button", { name: /create viewer account/i }).click();
  return email;
}

/** Stops every running scenario (the e2e environment is a dedicated sandbox) so a test can launch its own. */
export async function stopAllScenarios(request: APIRequestContext) {
  const res = await request.get("/api/simulation/runs");
  if (!res.ok()) return;
  const body = await res.json();
  const runs: { id: string; status: string }[] = body.runs ?? body;
  for (const r of runs.filter((x) => x.status === "running")) {
    await request.post(`/api/simulation/runs/${r.id}/stop`, { headers: { "X-Requested-With": "aegistwin" } });
  }
}
