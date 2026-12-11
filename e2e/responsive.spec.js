import { test, expect } from "@playwright/test";
import { seedJourneyOrganization } from "./journey-fixture.js";

const sizes = [
  ["phone compact",320,568], ["phone portrait",390,844],
  ["phone landscape",844,390], ["tablet portrait",768,1024],
  ["tablet landscape",1024,768]
];

async function navigate(page, key) {
  const button = page.locator('aside [data-page="'+key+'"]');
  await button.evaluate(node => { const details = node.closest("details"); if (details) details.open = true; });
  await button.click();
}
async function noOverflow(page) {
  const dims = await page.evaluate(() => ({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
  expect(dims.scroll).toBeLessThanOrEqual(dims.width + 1);
}
async function selectOverlay(page, trigger, option, below) {
  await trigger.scrollIntoViewIfNeeded();
  const before = await below.evaluate(node=>node.getBoundingClientRect().top + window.scrollY);
  await trigger.click();
  const menu = page.locator(".floating-select-menu:visible");
  await expect(menu).toHaveCount(1);
  const position = await menu.boundingBox();
  const viewport = page.viewportSize();
  expect(position.x).toBeGreaterThanOrEqual(-1);
  expect(position.y).toBeGreaterThanOrEqual(-1);
  expect(position.x+position.width).toBeLessThanOrEqual(viewport.width+1);
  expect(position.y+position.height).toBeLessThanOrEqual(viewport.height+1);
  expect(Math.abs(await below.evaluate(node=>node.getBoundingClientRect().top + window.scrollY)-before)).toBeLessThanOrEqual(1);
  await menu.getByRole("button",{name:option}).click();
  await expect(menu).toHaveCount(0);
  await noOverflow(page);
}

for(const [name,width,height] of sizes) {
  test("responsive: "+name, async ({page})=>{
    // The full journey scenario needs more time on mobile and tablet CI viewports.
    test.setTimeout(90000);
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.setViewportSize({width,height});
    await page.route("**/api/status",route=>route.fulfill({json:{available:false}}));
    await seedJourneyOrganization(page);
    await page.goto("/");
    await expect(page.locator("#content h1")).toHaveText("Dashboard");
    await noOverflow(page);
    await page.locator(".org-picker-trigger").click();
    await page.locator(".org-picker-menu").getByRole("button",{name:/Orienta Srl/}).click();
    await expect(page.locator(".journey-hero")).toBeVisible();
    await page.locator("#dashboardDetails > summary").click();
    await expect(page.locator("#content .priority-overview")).toBeVisible();
    await page.locator("#dashboardDetails > summary").click();
    await noOverflow(page);
    await navigate(page,"risk");
    const role=page.locator('#assessment .screening-trigger').nth(0);
    const scenario=page.locator('#assessment .screening-trigger').nth(1);
    const below=page.locator('#assessment [name="owner"]');
    await expect(role).toHaveText("Seleziona ruolo");
    await selectOverlay(page,role,/Utilizzatore/,below);
    await selectOverlay(page,scenario,/Finalità dell’allegato III/,below);
    await page.getByRole("button",{name:"Verifica obblighi possibili"}).click();
    await expect(page.locator("#assessmentResult")).toContainText("allegato III");
    await noOverflow(page);
    await navigate(page,"consultations");
    await selectOverlay(page,page.locator(".consultation-type-trigger"),/Intervista/,page.locator("#consultForm [name=note]"));
    await page.locator("#consultForm [name=name]").fill("Intervista test");
    await page.locator("#consultForm [name=note]").fill("Team test");
    await selectOverlay(page,page.locator("#consultForm .risk-trigger").nth(1),/In corso/,page.locator("#consultForm button:not([type])").first());
    await page.getByRole("button",{name:"Salva rilevazione"}).click();
    await expect(page.getByRole("row").filter({hasText:"Intervista test"})).toContainText("In corso");
    await noOverflow(page);
    await navigate(page,"training");
    await page.locator("#extraform [name=name]").fill("Corso test");
    await page.locator("#extraform [name=note]").fill("Team");
    await selectOverlay(page,page.locator("#extraform .risk-trigger"),/Da fare/,page.locator("#trainingSubmit"));
    await page.locator("#trainingSubmit").click();
    await expect(page.getByRole("row").filter({hasText:"Corso test"})).toBeVisible();
    await noOverflow(page);
    for(const key of ["tasks","docs","profile","settings"]){
      await navigate(page,key);
      await noOverflow(page);
    }
    await page.locator("#copilot").click();
    await expect(page.locator("#advisorForm")).toBeVisible();
    await noOverflow(page);
    await page.getByRole("button",{name:"Guida normativa e AI opzionale"}).click();
    await page.locator("#homechat [name=message]").fill("Cos’è l’AI Act?");
    await page.locator("#homechat button").click();
    await expect(page.locator("#messages .bubble").last()).not.toBeEmpty();
    const chat=await page.locator("#chat").boundingBox();
    expect(chat.y).toBeGreaterThanOrEqual(-1);
    expect(chat.y+chat.height).toBeLessThanOrEqual(height+1);
    await page.locator("#closechat").click();
    await page.reload();
    await page.locator(".org-picker-trigger").click();
    await page.locator(".org-picker-menu").getByRole("button",{name:/Orienta Srl/}).click();
    await navigate(page,"consultations");
    await expect(page.getByRole("row").filter({hasText:"Intervista test"})).toBeVisible();
    await noOverflow(page);
    expect(errors).toEqual([]);
  });
}
