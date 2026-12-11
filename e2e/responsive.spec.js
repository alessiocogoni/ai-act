import { test, expect } from "@playwright/test";
import { seedJourneyOrganization } from "./journey-fixture.js";

const sizes = [
  ["phone compact",320,568], ["phone portrait",390,844],
  ["phone landscape",844,390], ["tablet portrait",768,1024],
  ["tablet landscape",1024,768]
];

async function noOverflow(page) {
  const dims = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth
  }));
  expect(dims.scroll, "la pagina non deve avere overflow orizzontale").toBeLessThanOrEqual(dims.width + 1);
}

async function openPage(page, key) {
  const button = page.locator('#primaryNav button[data-page="' + key + '"]');
  const group = button.locator("xpath=ancestor::details[1]");
  if (await group.count()) await group.locator("summary").click();
  await expect(button).toBeVisible();
  await button.click();
  await expect(page.locator("#content h1").first()).toBeVisible();
  await noOverflow(page);
}

for (const [name,width,height] of sizes) {
  test("responsive: " + name, async ({page}) => {
    test.setTimeout(45000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.setViewportSize({width,height});
    await page.route("**/api/status", route => route.fulfill({json:{available:false}}));
    await seedJourneyOrganization(page);
    await page.goto("/");
    await expect(page.locator("#content h1")).toHaveText("Dashboard");
    await noOverflow(page);

    // The selected workspace is deliberately not restored between sessions.
    await page.locator(".org-picker-trigger").click();
    await page.locator(".org-picker-menu").getByRole("button",{name:/Orienta Srl/}).click();
    await expect(page.locator(".journey-hero")).toBeVisible();

    // Check the navigation and page layouts at each breakpoint. The detailed
    // workflows are exercised by journey.spec.js and workspace.spec.js.
    for (const key of ["advisor","profile","systems","risk","compliance","tasks","training","docs","evidence","consultations","settings"]) {
      await openPage(page,key);
    }

    // The account picker must remain usable without widening the viewport.
    const picker = page.locator(".org-picker-trigger");
    await picker.click();
    await expect(page.locator(".org-picker-menu")).toBeVisible();
    await page.locator(".org-picker-menu").getByRole("button",{name:/Orienta Srl/}).click();
    await noOverflow(page);
    expect(errors).toEqual([]);
  });
}
