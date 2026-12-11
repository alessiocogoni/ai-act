import { complianceMatrix } from "../risk.js";

export function journeyOrganization({ name = "Orienta Srl", complete = true, extraData = {} } = {}) {
  const assessmentDate = new Date().toISOString().slice(0, 10);\n  const system = {
    id: "e2e-ai",
    name: "Assistente IA HR",
    purpose: "Supporto alla selezione e organizzazione dei CV",
    assessment: complete
      ? { date: assessmentDate, scenario: "annex3", role: "deployer", transparency: false, owner: "Referente test" }
      : undefined,
  };
  const data = {
    systems: [system],
    tasks: complete ? [{ id: "e2e-task", name: "Verifica procedura", status: "Completata" }] : [],
    training: complete ? [{ id: "e2e-training", name: "Formazione iniziale", status: "Completato" }] : [],
    complianceChecks: [],
    complianceEvidence: [],
    ...extraData,
  };
  if (complete) {
    const rows = complianceMatrix(data);
    data.complianceChecks = rows.map(row => ({
      key: row.key,
      status: "Verificata",
      reason: "Verifica registrata esclusivamente per test end-to-end.",
      owner: "Referente test",
      date: assessmentDate,
    }));
    data.complianceEvidence = rows.map((row, index) => ({
      id: "e2e-evidence-" + index,
      key: row.key,
      title: "Evidenza di test",
      reference: "Procedura interna di test",
      date: assessmentDate,
      note: "Dato sintetico non riferito a un'organizzazione reale.",
    }));
  }
  return {
    id: "e2e-org",
    name,
    displayName: name,
    sector: "Servizi",
    contact: "Referente test",
    data,
  };
}

export async function seedJourneyOrganization(page, options = {}) {
  const organization = journeyOrganization(options);
  await page.addInitScript(org => {
    if (!localStorage.getItem("aio-orgs-v2")) localStorage.setItem("aio-orgs-v2", JSON.stringify([org]));
  }, organization);
  return organization;
}
