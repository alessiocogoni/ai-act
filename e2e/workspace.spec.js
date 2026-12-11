import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { seedJourneyOrganization } from "./journey-fixture.js";

const port=process.env.E2E_PORT||"18764";
const base="http://127.0.0.1:"+port;
const headers={Origin:base};
const key="test-only-key-at-least-24-characters";
const password="a-test-password-only";
const consent={acceptTerms:true,ackPrivacy:true,termsVersion:"2026-12-01-pilot",privacyVersion:"2026-12-01-pilot"};
const emailFor=name=>name+"-"+Date.now()+"@example.test";
const payload=email=>({email,password,key,firstName:"Test",lastName:"User",organization:"Organizzazione privata",kind:"Azienda privata",...consent});
function mailToken(email,purpose) {
  try {
    const rows=readFileSync("private/e2e-mail-"+port+".jsonl","utf8").split("\n").filter(Boolean).map(JSON.parse);
    return rows.filter(row=>row.to?.includes(email)).map(row=>row.text.match(new RegExp("#"+purpose+"=([a-f0-9]{64})"))?.[1]).filter(Boolean).at(-1)||"";
  }catch{return "";}
}
async function waitToken(email,purpose) {
  await expect.poll(()=>mailToken(email,purpose)).toMatch(/^[a-f0-9]{64}$/);
  return mailToken(email,purpose);
}
async function navigate(page,key) {
  const button=page.locator('aside [data-page="'+key+'"]');
  await button.evaluate(node=>{const d=node.closest("details");if(d)d.open=true;});
  await button.click();
}
async function selectOrg(page,name) {
  await page.locator(".org-picker-trigger").click();
  await page.locator(".org-picker-menu").getByRole("button",{name}).click();
}
async function selectScreening(page,role,scenario){
  await page.getByRole("button",{name:/^Ruolo:/}).click();
  await page.locator("#screeningOptions-role").getByRole("button",{name:role}).click();
  await page.getByRole("button",{name:/^Contesto principale:/}).click();
  await page.locator("#screeningOptions-scenario").getByRole("button",{name:scenario}).click();
}
async function local(page){
  await page.route("**/api/status",route=>route.fulfill({json:{available:true,accountEnabled:false,registrationEnabled:false}}));
}
test("mobile local legacy consultations, explicit selection and persistence",async({page})=>{
  const errors=[];page.on("pageerror",error=>errors.push(error.message));
  await local(page);
  await seedJourneyOrganization(page,{name:"Dati precedenti",extraData:{interviews:[{name:"Colloquio HR",note:"CV",status:"Da fare"}],survey:[{name:"Questionario HR",note:"Team",status:"Completato"}]}});
  await page.setViewportSize({width:390,height:844});
  await page.goto("/");
  await selectOrg(page,/Dati precedenti/);
  await navigate(page,"consultations");
  await expect(page.getByText("Colloquio HR")).toBeVisible();
  await expect(page.getByText("Questionario HR")).toBeVisible();
  await page.getByRole("row").filter({hasText:"Colloquio HR"}).getByRole("button",{name:"Modifica"}).click();
  await page.locator("#consultForm [name=name]").fill("Colloquio aggiornato");
  await page.getByRole("button",{name:"Salva rilevazione"}).click();
  await page.reload();
  await selectOrg(page,/Dati precedenti/);
  await navigate(page,"consultations");
  await expect(page.getByText("Colloquio aggiornato")).toBeVisible();
  await navigate(page,"risk");
  await selectScreening(page,/Utilizzatore/,/Finalità dell’allegato III/);
  await page.getByRole("button",{name:"Verifica obblighi possibili"}).click();
  await expect(page.locator("#assessmentResult")).toContainText("allegato III");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  expect(errors).toEqual([]);
});
test("local screening saves and reloads evidence",async({page})=>{
  await local(page);
  await seedJourneyOrganization(page,{name:"Orienta Srl · Demo",complete:false});
  await page.goto("/");
  await selectOrg(page,/Orienta Srl/);
  await navigate(page,"systems");
  await page.getByRole("button",{name:"Valuta",exact:true}).click();
  await selectScreening(page,/Utilizzatore/,/Finalità dell’allegato III/);
  await page.getByLabel("Responsabile").fill("Referente di prova");
  await page.getByLabel("Data di riesame").fill("2027-01-15");
  await page.getByLabel("Motivazione").fill("Il sistema supporta la valutazione dei candidati.");
  await page.getByRole("button",{name:"Verifica obblighi possibili"}).click();
  const oversight=page.locator('[name="done-oversight"]');
  await oversight.check();
  await page.locator('[name="evidence-oversight"]').fill("Procedura HR di prova");
  await page.getByRole("button",{name:"Salva valutazione nella scheda"}).click();
  await expect(page.locator("#assessmentNotice")).toContainText("Valutazione salvata");
  await page.reload();await selectOrg(page,/Orienta Srl/);
  await navigate(page,"systems");
  await page.getByRole("button",{name:"Valutazione salvata",exact:true}).click();
  await expect(page.getByLabel("Responsabile")).toHaveValue("Referente di prova");
  await expect(oversight).toBeChecked();
  await expect(page.locator('[name="evidence-oversight"]')).toHaveValue("Procedura HR di prova");
});
test("local account preview is disabled and cookie information is available",async({page})=>{
  await local(page);await page.goto("/");
  await page.locator("#accountToolbar").getByRole("button",{name:"Registrati"}).click();
  await expect(page.locator("#accountDialog")).toBeVisible();
  await expect(page.locator("#accountActionForm [name=email]")).toBeDisabled();
  await expect(page.getByText("Area account non attiva.",{exact:true})).toBeVisible();
  await page.locator("#accountDialogClose").click();
  await page.getByRole("button",{name:"Preferenze cookie"}).click();
  await expect(page.locator("#accountDialog")).toContainText("Non sono implementati cookie opzionali");
});
test("registration UI, email verification, account menu and server organization PDF",async({page,playwright})=>{
  // This integration path exercises several password derivations and email flows.
  test.setTimeout(60000);
  const errors=[];page.on("pageerror",error=>errors.push(error.message));
  const email=emailFor("owner");
  const statusResponse=page.waitForResponse(response=>response.url().endsWith("/api/status"));
  await page.goto("/");await statusResponse;
  await page.locator("#accountToolbar").getByRole("button",{name:"Registrati"}).click();
  const form=page.locator("#accountActionForm");
  await expect(form.locator('[name=email]')).toBeEnabled();
  for(const [name,value] of Object.entries({firstName:"Test",lastName:"User",organization:"Organizzazione privata",email,password,confirm:password,key}))await form.locator('[name="'+name+'"]').fill(value);
  await form.locator('[name=kind]').selectOption("Azienda privata");
  await form.locator('[name=acceptTerms]').check();
  await form.locator('[name=ackPrivacy]').check();
  await form.getByRole("button",{name:"Crea account e organizzazione"}).click();
  await expect(page.locator("#accountFormNotice")).toContainText("Registrazione ricevuta");
  const token=await waitToken(email,"verify");
  expect((await page.request.post("/api/login",{headers,data:{email,password}})).status()).toBe(403);
  await page.goto("/?verification=test#verify="+token);
  await expect(page.locator("#accountDialogTitle")).toHaveText("Verifica indirizzo email");
  await page.locator("#accountActionForm [name=password]").fill(password);
  await page.getByRole("button",{name:"Conferma email",exact:true}).click();
  await expect(page.locator("#accountFormNotice")).toContainText("Email verificata");
  await page.locator("#accountActionForm [name=email]").fill(email);
  await page.locator("#accountActionForm [name=password]").fill(password);
  await page.locator("#accountActionForm").getByRole("button",{name:"Accedi",exact:true}).click();
  await expect(page.locator("#accountMenuTrigger")).toBeVisible();
  await selectOrg(page,/Organizzazione privata/);
  await navigate(page,"profile");
  await page.locator('#profileform [name="sector"]').fill("Servizi");
  await page.locator('#profileform [name="contact"]').fill("Responsabile test");
  await page.locator('#profileform [name="legalForm"]').fill("Società a responsabilità limitata");
  await page.locator('#profileform [name="ateco"]').fill("62.01.00");
  await page.locator('#profileform [name="visura"]').setInputFiles({name:"visura.pdf",mimeType:"application/pdf",buffer:Buffer.from("%PDF-1.7\n%%EOF")});
  await expect(page.locator("#visuraStatus")).toContainText("da salvare");
  await expect(page.locator("#visuraAnalysisStatus")).toContainText("Il PDF può comunque essere conservato.");
  await page.getByRole("button",{name:"Salva profilo"}).click();
  await page.getByRole("button",{name:"Salva modifiche sul server"}).click();
  await expect(page.locator("#accountStatus")).toContainText("Salvataggio completato.");
  await page.reload();
  await expect(page.locator("#accountMenuTrigger")).toBeVisible();
  await selectOrg(page,/Organizzazione privata/);
  await navigate(page,"profile");
  await expect(page.locator('#profileform [name="sector"]')).toHaveValue("Servizi");
  await expect(page.locator('#profileform [name="legalForm"]')).toHaveValue("Società a responsabilità limitata");
  await expect(page.locator('#profileform [name="ateco"]')).toHaveValue("62.01.00");
  const download=page.waitForEvent("download");
  await page.getByRole("button",{name:"Apri PDF"}).click();
  expect((await download).suggestedFilename()).toBe("visura.pdf");
  const {id}=(await (await page.request.get("/api/orgs")).json())[0];
  const initialAuditResponse=await page.request.get("/api/orgs/"+id+"/audit");
  expect(initialAuditResponse.status()).toBe(200);
  const initialAudit=await initialAuditResponse.json();
  expect(initialAudit.integrity.valid).toBe(true);
  expect(initialAudit.events.map(event=>event.action)).toContain("organization.created");
  expect(initialAudit.events.map(event=>event.action)).toContain("workspace.updated");
  const assessmentResponse=await page.request.post("/api/orgs/"+id+"/normative-assessments",{headers,data:{
    role:"provider",scenario:"annex3",facts:{}
  }});
  expect(assessmentResponse.status()).toBe(201);
  const assessment=await assessmentResponse.json();
  expect(assessment.registryVersion).toBe("2026-12-11.2");
  expect(assessment.engineVersion).toBe("1.0.0");
  expect(assessment.result.engineVersion).toBe("1.0.0");
  expect(assessment.version).toBe(1);
  expect(assessment.reviewStatus).toBe("unreviewed");
  expect(assessment.result.legalConclusion).toBe(false);
  expect(assessment.result.nextQuestion.key).toBe("generatesOrManipulatesRelevantMaterial");
  const updatedAssessmentResponse=await page.request.patch("/api/orgs/"+id+"/normative-assessments/"+assessment.id,{headers,data:{
    expectedVersion:1,
    facts:{
      generatesOrManipulatesRelevantMaterial:false,
      usesSpecialCategoryDataForBias:false,
      safetyComponent:false,
      generatesSyntheticContent:false,
      companySize:"other",
    }
  }});
  expect(updatedAssessmentResponse.status()).toBe(200);
  const updatedAssessment=await updatedAssessmentResponse.json();
  expect(updatedAssessment.version).toBe(2);
  expect(updatedAssessment.result.nextQuestion).toBeNull();
  expect((await page.request.patch("/api/orgs/"+id+"/normative-assessments/"+assessment.id,{headers,data:{
    expectedVersion:1,facts:{usesSpecialCategoryDataForBias:false}
  }})).status()).toBe(409);
  expect((await page.request.post("/api/orgs/"+id+"/normative-assessments",{headers,data:{
    role:"provider",scenario:"other",systemId:"not-in-this-organization",facts:{}
  }})).status()).toBe(404);
  expect((await page.request.get("/api/orgs/"+id+"/normative-assessments?systemId=not-in-this-organization")).status()).toBe(404);
  expect((await page.request.post("/api/orgs/"+id+"/normative-assessments",{headers,data:{
    role:"provider",scenario:"other",facts:{email:"not-allowed@example.test"}
  }})).status()).toBe(400);
  const assessmentList=await (await page.request.get("/api/orgs/"+id+"/normative-assessments")).json();
  expect(assessmentList).toHaveLength(1);
  expect(assessmentList[0].id).toBe(assessment.id);
  expect(assessmentList[0].version).toBe(2);
  expect(assessmentList[0].engineVersion).toBe("1.0.0");
  expect(assessmentList[0].facts).toBeUndefined();
  const assessmentDetail=await (await page.request.get("/api/orgs/"+id+"/normative-assessments/"+assessment.id)).json();
  expect(assessmentDetail.version).toBe(2);
  expect(assessmentDetail.facts.generatesOrManipulatesRelevantMaterial).toBe(false);
  expect(assessmentDetail.result.registryVersion).toBe("2026-12-11.2");
  expect(assessmentDetail.engineVersion).toBe("1.0.0");
  expect(assessmentDetail.versions[0].engineVersion).toBe("1.0.0");
  expect(assessmentDetail.versions.map(item=>item.version)).toEqual([2,1]);

  await navigate(page,"systems");
  await page.locator("#add").click();
  await page.locator('#fields [name="name"]').fill("Assistente test");
  await page.locator('#fields [name="purpose"]').fill("Supporto alla redazione di bozze interne");
  await page.locator("#editForm").getByRole("button",{name:"Salva",exact:true}).click();
  await page.getByRole("button",{name:"Salva modifiche sul server"}).click();
  await expect(page.locator("#accountStatus")).toContainText("Salvataggio completato.");

  await navigate(page,"risk");
  await page.locator('#assessment [name="system"]').selectOption({label:"Assistente test"});
  await page.locator('#assessment [name="role"]').selectOption("provider");
  await page.locator('#assessment [name="scenario"]').selectOption("annex3");
  await page.locator("#assessment button[type=submit]").click();
  await page.getByRole("button",{name:"Salva modifiche sul server"}).click();
  await expect(page.locator("#accountStatus")).toContainText("Salvataggio completato.");
  await expect(page.locator("#startNormativeGuided")).toBeEnabled();
  await expect(page.locator("#normativeEngineNotice")).toContainText("Nessuna valutazione salvata");
  await page.locator("#startNormativeGuided").click();
  await expect(page.locator('[data-engine-key="generatesOrManipulatesRelevantMaterial"]')).toBeVisible();
  await page.locator('[data-engine-key="generatesOrManipulatesRelevantMaterial"][data-engine-value="false"]').click();
  await expect(page.locator('[data-engine-key="usesSpecialCategoryDataForBias"]')).toBeVisible();
  await page.locator('[data-engine-key="usesSpecialCategoryDataForBias"][data-engine-value="false"]').click();
  await expect(page.locator('[data-engine-key="safetyComponent"]')).toBeVisible();
  await page.locator('[data-engine-key="safetyComponent"][data-engine-value="false"]').click();
  await expect(page.locator('[data-engine-key="generatesSyntheticContent"]')).toBeVisible();
  await page.locator('[data-engine-key="generatesSyntheticContent"][data-engine-value="false"]').click();
  await expect(page.locator('[data-engine-key="companySize"]')).toBeVisible();
  await page.locator('[data-engine-key="companySize"][data-engine-value="other"]').click();
  await expect(page.locator("#normativeEngineFlow")).toContainText("Esiti dello screening");
  await expect(page.locator("#normativeEngineFlow")).toContainText("Versione 6");
  await expect(page.locator("#normativeEngineFlow")).toContainText("2026-12-11.2");
  const systemId=await page.locator('#assessment [name="system"]').inputValue();
  const systemAssessments=await(await page.request.get("/api/orgs/"+id+"/normative-assessments?systemId="+systemId)).json();
  expect(systemAssessments).toHaveLength(1);
  expect(systemAssessments[0].version).toBe(6);
  const guidedAssessment=await(await page.request.get("/api/orgs/"+id+"/normative-assessments/"+systemAssessments[0].id)).json();
  expect(guidedAssessment.systemId).toBe(systemId);
  expect(guidedAssessment.versions).toHaveLength(6);
  expect(guidedAssessment.result.nextQuestion).toBeNull();

  await navigate(page,"audit");
  await expect(page.locator("#auditIntegrity")).toContainText("Integrità della catena verificata");
  await expect(page.locator("#auditEvents")).toContainText("Organizzazione creata");
  const other=await playwright.request.newContext({baseURL:base});
  try{
    const reader=emailFor("reader");
    expect((await other.post("/api/register",{headers,data:payload(reader)})).status()).toBe(201);
    const verify=await waitToken(reader,"verify");
    expect((await other.post("/api/verification/confirm",{headers,data:{token:verify,password}})).status()).toBe(200);
    expect((await other.post("/api/login",{headers,data:{email:reader,password}})).status()).toBe(200);
    expect((await other.get("/api/orgs/"+id)).status()).toBe(404);
    expect((await other.get("/api/orgs/"+id+"/document")).status()).toBe(404);
    expect((await other.get("/api/orgs/"+id+"/audit")).status()).toBe(404);
    expect((await other.get("/api/orgs/"+id+"/normative-assessments")).status()).toBe(404);
    expect((await page.request.post("/api/orgs/"+id+"/invitations",{headers,data:{email:reader,role:"viewer"}})).status()).toBe(201);
    const invite=await waitToken(reader,"invite");
    expect((await other.post("/api/account/invitation",{headers,data:{token:invite}})).status()).toBe(200);
    expect((await other.get("/api/orgs/"+id+"/audit")).status()).toBe(403);
    expect((await other.get("/api/orgs/"+id+"/normative-assessments")).status()).toBe(200);
    expect((await other.get("/api/orgs/"+id+"/normative-assessments/"+assessment.id)).status()).toBe(200);
    expect((await other.patch("/api/orgs/"+id+"/normative-assessments/"+assessment.id,{headers,data:{expectedVersion:2,facts:{safetyComponent:false}}})).status()).toBe(403);
    expect((await other.post("/api/orgs/"+id+"/normative-assessments",{headers,data:{role:"provider",scenario:"other",facts:{}}})).status()).toBe(403);
    const updatedAudit=await (await page.request.get("/api/orgs/"+id+"/audit?limit=100")).json();
    expect(updatedAudit.integrity.valid).toBe(true);
    expect(updatedAudit.events.map(event=>event.action)).toContain("invitation.created");
    expect(updatedAudit.events.map(event=>event.action)).toContain("membership.invitation_accepted");
    expect(updatedAudit.events.map(event=>event.action)).toContain("normative.assessment.created");
    expect(updatedAudit.events.map(event=>event.action)).toContain("normative.assessment.updated");
    const workspace=await(await other.get("/api/orgs/"+id)).json();
    expect(workspace.role).toBe("viewer");
    expect(workspace.visuraData).toBeUndefined();
    expect((await other.put("/api/orgs/"+id,{headers,data:workspace})).status()).toBe(403);
    expect((await page.request.put("/api/orgs/"+id,{data:workspace})).status()).toBe(403);
    expect((await page.request.put("/api/orgs/"+id,{headers,data:{...workspace,version:workspace.version-1,keepDocument:true}})).status()).toBe(409);
    expect((await page.request.post("/api/orgs/"+id+"/copilot",{headers,data:{question:"AI Act"}})).status()).toBe(503);
  }finally{await other.dispose();}
  expect(errors).toEqual([]);
});
