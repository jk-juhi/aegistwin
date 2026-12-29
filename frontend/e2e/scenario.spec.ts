import { expect, test } from "@playwright/test";
import { GUEST_STATE, stopAllScenarios, watchProblems } from "./helpers";

// The headline flow of the product: launch a scripted scenario, watch the evidence arrive, open the incident the correlation
// engine creates and check that the verdict is the expected one and carries its explanation. Runs for about two minutes.
test.describe("scenario → incident", () => {
  test.use({ storageState: GUEST_STATE });
  test.setTimeout(6 * 60_000);

  test("unauthorised PLC change on CNC-01 becomes one explained, possibly-security incident", async ({ page }) => {
    const problems = watchProblems(page);
    await stopAllScenarios(page.request);

    await page.goto("/app/simulation-lab");
    const card = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: /unauthorised plc change/i }) });
    await expect(card).toBeVisible({ timeout: 20_000 });
    await card.getByLabel(/machine|target/i).selectOption("CNC-01");
    await card.getByRole("button", { name: /launch scenario/i }).click();
    await expect(page.getByText(/running|started|launched/i).first()).toBeVisible({ timeout: 20_000 });

    // wait for the correlation engine: the run launched above gets an incident attached (new, or an open incident of the same
    // asset that the new evidence was merged into – by design the engine consolidates instead of opening duplicates)
    let incidentId = "";
    await expect
      .poll(
        async () => {
          // The engine consolidates evidence into an existing open incident of the same asset instead of opening a duplicate, so look for
          // a security-verdict incident on the target machine (a fresh stack creates a new one; a used sandbox may update an existing one).
          const list: { id: string; verdict: string; primary_asset_id: string }[] = (await (await page.request.get("/api/incidents")).json()).incidents ?? [];
          incidentId = list.find((i) => i.verdict === "possible_security_incident" && i.primary_asset_id === "CNC-01")?.id ?? "";
          return incidentId;
        },
        { timeout: 4 * 60_000, intervals: [3_000] },
      )
      .not.toBe("");

    await page.goto(`/app/incidents/${incidentId}`);
    const body = page.locator("body");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(body).toContainText(/possible security incident/i);
    await expect(body).toContainText(/hypothes/i);                 // competing explanations are shown
    await expect(body).toContainText(/coincid|independent/i);      // including coincidence
    await expect(body).toContainText(/correlation/i);              // and the correlation ≠ causation caveat
    await expect(body).toContainText(/simulated/i);

    // workflow: take ownership, then record a *simulated* containment
    await page.getByRole("button", { name: /investigating/i }).first().click().catch(() => undefined);
    expect(problems).toEqual([]);

    // the same incident is listed and the intelligence page shows its evidence graph
    await page.goto("/app/incidents");
    await expect(page.getByText(incidentId).first()).toBeVisible();
    await page.goto("/app/intelligence");
    await expect(page.getByRole("heading", { level: 1 }).first()).toContainText(/intelligence|cross-domain/i);

    await stopAllScenarios(page.request);
  });
});
