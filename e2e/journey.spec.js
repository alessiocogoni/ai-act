import { test, expect } from "@playwright/test";

test("guided pathway redirects attempts to open future steps", async ({ page }) => {
  await page.route("**/api/status", route => route.fulfill({ json: { available: false, accountEnabled: false } }));
  await page.addInitScript(() => localStorage.setItem("aio-orgs-v2", JSON.stringify([{
    id: "journey",
    name: "Demo percorso",
    sector: "Servizi",
    contact: "Referente",
    data: { systems: [{ id: "s", name: "ChatGPT", purpose: "Email", risk: "Da valutare" }], tasks: [] }
  }])));
  await page.goto("/");
  await expect(page.locator(".journey-welcome")).toBeVisible();
  await page.locator(".org-picker-trigger").click();
  await page.locator(".org-picker-menu").getByRole("button", { name: /Demo percorso/ }).click();

  await expect(page.locator(".journey-list li")).toHaveCount(7);
  await expect(page.locator(".journey-next")).toContainText("3 DI 7");
  await page.locator(".journey-next button").click();
  await expect(page.locator("#assessment [name=system]")).toHaveValue("s");
  await expect(page.locator(".journey-page-strip")).toContainText("TAPPA 3 DI 7");

  await page.locator(".journey-page-strip button").click();
  await page.locator('.journey-step[data-journey-page="docs"]').click();
  await expect(page.locator(".journey-page-strip")).toContainText("TAPPA 3 DI 7");
  await expect(page.locator("#assessment")).toBeVisible();
});
