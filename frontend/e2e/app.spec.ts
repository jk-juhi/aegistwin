import { expect, test } from "@playwright/test";
import { GUEST_STATE, watchProblems } from "./helpers";

const APP_ROUTES: { path: string; heading: RegExp }[] = [
  { path: "/app/dashboard", heading: /dashboard|plant|overview/i },
  { path: "/app/digital-twin", heading: /digital twin/i },
  { path: "/app/machines", heading: /machines|assets/i },
  { path: "/app/machines/CNC-01", heading: /cnc/i },
  { path: "/app/predictive-maintenance", heading: /predictive maintenance/i },
  { path: "/app/cybersecurity", heading: /cyber|security/i },
  { path: "/app/intelligence", heading: /intelligence|cross-domain/i },
  { path: "/app/incidents", heading: /incidents/i },
  { path: "/app/simulation-lab", heading: /simulation lab/i },
  { path: "/app/ai-analyst", heading: /analyst/i },
  { path: "/app/cloud", heading: /cloud/i },
  { path: "/app/analytics", heading: /analytics|models/i },
  { path: "/app/notifications", heading: /notifications/i },
  { path: "/app/settings", heading: /settings/i },
];

test.describe("application console (guest analyst)", () => {
  test.use({ storageState: GUEST_STATE }); // one guest login for the whole suite (the demo endpoint is rate limited per IP)

  for (const { path, heading } of APP_ROUTES) {
    test(`${path} renders without errors`, async ({ page }) => {
      const problems = watchProblems(page);
      const consoleErrors: string[] = [];
      page.on("console", (m) => {
        // 4xx responses that a page provokes on purpose (e.g. 403 for a missing permission) are logged by the browser itself
        if (m.type() === "error" && !/Failed to load resource/i.test(m.text())) consoleErrors.push(m.text());
      });
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }).first()).toContainText(heading, { timeout: 20_000 });
      await expect(page.getByText(/application error|something went wrong/i)).toHaveCount(0);
      await page.waitForTimeout(1500); // let the first live frame and data fetches land
      expect(problems).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });
  }

  test("dashboard shows the whole fleet and live data", async ({ page }) => {
    await page.goto("/app/dashboard");
    await expect(page.getByText("CNC-01").first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("OVEN-01").first()).toBeVisible();
    await expect(page.getByText("Live", { exact: true }).first()).toBeVisible();
  });

  test("machine list filters by search", async ({ page }) => {
    await page.goto("/app/machines");
    await page.getByRole("searchbox").or(page.getByPlaceholder(/search/i)).first().fill("oven");
    await expect(page.getByText("OVEN-01").first()).toBeVisible();
    await expect(page.getByRole("link", { name: /CNC-01/ })).toHaveCount(0);
  });

  test("a what-if prediction returns a failure risk with its disclosure", async ({ page }) => {
    await page.goto("/app/predictive-maintenance");
    await expect(page.getByText(/failure risk/i).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/AI4I|synthetic/i).first()).toBeVisible();
  });

  test("the AI analyst answers from platform data and states its mode", async ({ page }) => {
    await page.goto("/app/ai-analyst");
    await expect(page.getByText(/rules-based|LLM:/i).first()).toBeVisible({ timeout: 20_000 });
    const box = page.getByRole("textbox").first();
    await box.fill("Which machines currently have the highest anomaly score?");
    await box.press("Enter");
    await expect(page.getByText(/source|grounded|S1/i).first()).toBeVisible({ timeout: 45_000 });
    await expect(page.getByText(/read-only/i).first()).toBeVisible();
  });

  test("the guided tour can be started and closed", async ({ page }) => {
    await page.goto("/app/dashboard");
    await page.getByRole("button", { name: /take the tour/i }).click();
    await expect(page.getByRole("dialog").or(page.getByText(/step 1/i)).first()).toBeVisible();
    await page.keyboard.press("Escape");
  });

  test("feedback dialog validates and submits", async ({ page }) => {
    await page.goto("/app/dashboard");
    await page.getByRole("button", { name: /feedback/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /send/i }).click();                 // empty form: validation summary, nothing sent
    await expect(dialog.getByRole("alert").first()).toBeVisible();
    await dialog.getByRole("textbox").first().fill("Automated end-to-end test feedback, please ignore.");
    await dialog.getByRole("radio", { name: /5 of 5/ }).check({ force: true });
    await dialog.getByRole("button", { name: /send/i }).click();
    await expect(page.getByText(/thank/i).first()).toBeVisible({ timeout: 15_000 });
  });

  test("the guest cannot reach administration", async ({ page }) => {
    await page.goto("/app/settings");
    await expect(page.getByRole("tab", { name: /audit/i })).toHaveCount(0);
    const res = await page.request.get("/api/audit");
    expect(res.status()).toBe(403);
  });
});
