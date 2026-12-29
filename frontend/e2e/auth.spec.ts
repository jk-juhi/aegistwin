import { expect, test } from "@playwright/test";
import { registerViewer, startGuestDemo, uniqueEmail, watchProblems } from "./helpers";

test.describe("authentication and roles", () => {
  test("the app redirects anonymous visitors to the login page", async ({ page }) => {
    await page.goto("/app/dashboard");
    await expect(page).toHaveURL(/\/login\?next=/);
  });

  test("guest demo lands on a dashboard that is labelled simulated", async ({ page }) => {
    const problems = watchProblems(page);
    await startGuestDemo(page);
    await expect(page.getByText(/simulated/i).first()).toBeVisible();
    await expect(page.getByText("Live", { exact: true }).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/guest demo/i).first()).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("wrong password shows an error and stays on the login page", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel(/e-?mail/i).fill(uniqueEmail("nobody"));
    await page.locator('input[type="password"]').first().fill("Not-The-Password-1");
    await page.getByRole("button", { name: /^sign in$/i }).click();
    await expect(page.getByText(/invalid e-?mail or password/i)).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("a new account is a viewer: no security console, no admin tabs", async ({ page }) => {
    const problems = watchProblems(page);
    await registerViewer(page);
    await expect(page).toHaveURL(/\/app\//, { timeout: 30_000 });
    const nav = page.getByRole("complementary", { name: /main navigation/i });
    await expect(nav.getByRole("link", { name: /dashboard/i })).toBeVisible();
    await expect(nav.getByRole("link", { name: /cybersecurity/i })).toHaveCount(0);
    await page.goto("/app/cybersecurity");
    await expect(page.getByText(/your role|cannot view|not permitted|permission/i).first()).toBeVisible();
    await page.goto("/app/settings");
    await expect(page.getByRole("tab", { name: /users/i })).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test("sign out ends the session", async ({ page }) => {
    await startGuestDemo(page);
    await page.getByRole("button", { name: /sign out/i }).click();
    await expect(page).toHaveURL("/");
    await page.goto("/app/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });

  test("registration will not submit a weak password and shows the policy", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel(/name/i).first().fill("Weak Pw");
    await page.getByLabel(/e-?mail/i).fill(uniqueEmail("weak"));
    await page.getByLabel(/^password/i).first().fill("short1");
    await expect(page.getByRole("list", { name: /password requirements/i })).toContainText(/at least 10 characters/i);
    await expect(page.getByRole("button", { name: /create viewer account/i })).toBeDisabled();
    await expect(page).toHaveURL(/\/register/);
  });
});
