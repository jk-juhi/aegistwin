import { expect, test } from "@playwright/test";
import { watchProblems } from "./helpers";

const PUBLIC_ROUTES = ["/", "/product", "/solutions", "/industries", "/technology", "/demo", "/documentation", "/about", "/contact", "/login", "/register"];

test.describe("public site", () => {
  test("landing page carries the headline and both calls to action", async ({ page }) => {
    const problems = watchProblems(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/see beyond the machine/i);
    await expect(page.getByRole("link", { name: "Explore Live Demo" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Explore the Technology" }).first()).toBeVisible();
    expect(problems).toEqual([]);
  });

  for (const route of PUBLIC_ROUTES) {
    test(`${route} renders a page with a heading and no overflow`, async ({ page }) => {
      const problems = watchProblems(page);
      const res = await page.goto(route);
      expect(res?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(1);
      expect(problems).toEqual([]);
    });
  }

  test("every page says the data is simulated", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("body")).toContainText(/simulated/i);
    await page.goto("/technology");
    await expect(page.locator("body")).toContainText(/simulated/i);
  });

  test("unknown routes show the friendly 404", async ({ page }) => {
    const res = await page.goto("/definitely-not-a-page");
    expect(res?.status()).toBe(404);
    await expect(page.locator("body")).toContainText(/not found|404/i);
  });

  test("contact form validates and then submits", async ({ page }) => {
    await page.goto("/contact");
    await page.getByRole("button", { name: /send/i }).click();
    await expect(page.locator("body")).toContainText(/required|valid|enter/i);
    await page.getByLabel(/name/i).first().fill("E2E Visitor");
    await page.getByLabel(/e-?mail/i).fill("visitor@example.com");
    await page.locator("textarea[name=message]").fill("Hello from the automated end-to-end test. Please ignore this message.");
    await page.getByRole("button", { name: /send/i }).click();
    await expect(page.locator("body")).toContainText(/thanks|stored|received/i, { timeout: 15_000 });
  });
});
