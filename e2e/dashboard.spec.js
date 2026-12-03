import {test,expect} from "@playwright/test";
for(const width of [1440,390,320]){
  test("executive dashboard uses recorded values at "+width,async({page})=>{
    const errors=[];page.on("pageerror",error=>errors.push(error.message));
    await page.setViewportSize({width,height:900});
    await page.route("**/api/status",route=>route.fulfill({json:{available:false,accountEnabled:false}}));
    await page.addInitScript(()=>localStorage.setItem("aio-orgs-v2",JSON.stringify([{id:"dash",name:"Demo indicatori",sector:"Servizi",contact:"Referente",data:{systems:[{id:"s",name:"ChatGPT",purpose:"Email"}],tasks:[]}}])));
    await page.goto("/");
    await page.locator(".org-picker-trigger").click();
    await page.locator(".org-picker-menu").getByRole("button",{name:/Demo indicatori/}).click();
    await expect(page.locator('[data-metric="systems"]')).toHaveText("1");
    await expect(page.locator('.executive-bars [data-series="pending"] strong')).toHaveText("1");
    await expect(page.locator(".executive-ring-center strong")).toHaveText("4");
    await expect(page.locator(".journey-next")).toBeVisible();
    await expect(page.locator("#advisorDashboardForm")).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    expect(errors).toEqual([]);
  });
}
