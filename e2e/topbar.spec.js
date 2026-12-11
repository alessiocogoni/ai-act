import {test,expect} from "@playwright/test";
import { seedJourneyOrganization } from "./journey-fixture.js";

for(const width of [1440,390]){
  test("top navigation remains accessible at "+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await page.route("**/api/status",route=>route.fulfill({json:{available:false,accountEnabled:false}}));
    await seedJourneyOrganization(page);
    await page.goto("/");
    await page.locator(".org-picker-trigger").click();
    await page.locator(".org-picker-menu").getByRole("button",{name:/Orienta Srl/}).click();
    const bar=page.locator(".site-topbar"),main=page.locator("main"),nav=page.locator("#primaryNav");
    await expect(bar.locator("#accountToolbar")).toBeVisible();
    await expect(bar.locator(".org-picker-trigger")).toBeVisible();
    const top=await bar.boundingBox(),content=await main.boundingBox();
    expect(content.x).toBeLessThanOrEqual(1);
    expect(content.y).toBeGreaterThanOrEqual(top.y+top.height-1);
    await nav.getByText("Percorso di adeguamento",{exact:true}).click();
    await expect(nav.getByRole("button",{name:"2. Registro IA"})).toBeVisible();
    await nav.getByRole("button",{name:"2. Registro IA"}).click();
    await expect(nav.locator("details[open]")).toHaveCount(0);
    await expect(nav.locator("details.contains-active")).toHaveCount(1);
    await nav.getByText("Strumenti e impostazioni",{exact:true}).click();
    await page.keyboard.press("Escape");
    await expect(nav.locator("details[open]")).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
  });
}
