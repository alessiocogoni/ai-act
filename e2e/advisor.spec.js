import { test, expect } from "@playwright/test";
test("advisor proposal requires confirmation and is isolated by organization",async({page})=>{
  await page.route("**/api/status",route=>route.fulfill({json:{available:false,accountEnabled:false}}));
  await page.goto("/");
  const select=async name=>{await page.locator(".org-picker-trigger").click();await page.locator(".org-picker-menu").getByRole("button",{name}).click();};
  await select(/Orienta Srl/);
  await page.locator("#advisorDashboardQuestion").fill("Registra un sistema IA Copilot per preparare email");
  await page.locator("#advisorDashboardForm button[type=submit]").click();
  await expect(page.locator("#advisorDraftForm [name=name]")).toHaveValue("Copilot");
  const count=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("aio-orgs-v2")||"[]").find(x=>x.id==="or")?.data.systems.filter(s=>s.name==="Copilot").length||0);
  expect(await count()).toBe(0);
  await page.getByRole("button",{name:"Conferma e registra"}).click();
  await expect(page.locator(".advisor-operation")).toContainText("Copilot");
  expect(await count()).toBe(1);
  await select(/Comune di Valleverde/);
  await expect(page.locator(".advisor-messages")).not.toContainText("Copilot");
  await expect(page.locator(".advisor-operation")).not.toContainText("Copilot");
});
