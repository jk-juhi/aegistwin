import { test as setup } from "@playwright/test";
import { GUEST_STATE, startGuestDemo } from "./helpers";

// One guest session shared by the app and scenario suites (POST /api/auth/demo is rate limited to 40/hour/IP).
setup("create the guest session", async ({ page }) => {
  await startGuestDemo(page);
  await page.context().storageState({ path: GUEST_STATE });
});
