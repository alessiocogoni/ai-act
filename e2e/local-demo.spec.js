import { test, expect } from "@playwright/test";

test("shows the local-demo warning when the persistent backend is unavailable", async ({ page }) => {
  await page.route("**/api/status", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ available: false, accountEnabled: false }),
  }));

  await page.goto("/");
  const notice = page.locator("#localModeNotice");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("soltanto in questo browser");
  await expect(notice).toContainText("Non inserire dati personali");
});
