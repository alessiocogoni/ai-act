import {
  NORMATIVE_REGISTRY_VERSION,
  NORMATIVE_REGISTRY_REVIEWED_AT,
  getNormativeRule,
} from "./normative-registry.js";

const QUESTIONS = Object.freeze({
  role: "Per questo sistema, l'organizzazione ne determina la finalità o lo immette sul mercato (provider), lo utilizza (deployer), oppure svolge entrambi i ruoli?",
  scenario: "Qual è la finalità prevista del sistema rispetto agli ambiti degli Allegati I e III?",
  generatesSyntheticContent: "Il sistema genera audio, immagini, video o testi sintetici?",
  intendedPurposeProhibited: "La finalità prevista include la generazione o manipolazione di materiale intimo o sessualmente esplicito realistico relativo a persone identificabili senza consenso?",
  reasonablyForeseeableReproducible: "Un risultato di questo tipo è ragionevolmente prevedibile e riproducibile con il sistema?",
  adequateSafeguards: "Sono presenti salvaguardie tecniche adeguate per impedire tali risultati?",
  deployerUseProhibited: "L'organizzazione intende utilizzare il sistema per generare o manipolare tale materiale?",
  usesSpecialCategoryDataForBias: "Per rilevare o correggere bias vengono trattati dati personali appartenenti a categorie particolari?",
  strictlyNecessary: "Il trattamento di questi dati è strettamente necessario per rilevare o correggere il bias?",
  alternativeDataIneffective: "È documentato che dati sintetici, anonimi o altri dati non consentono di raggiungere efficacemente l'obiettivo?",
  safeguardsInPlace: "Sono documentate misure di protezione, accesso limitato, divieto di trasferimento a terzi e cancellazione?",
  placedOnMarketBefore2026_08_02: "Il sistema generativo era già stato immesso sul mercato prima del 2 agosto 2026?",
  safetyComponent: "La funzione prevista del sistema serve a prevenire o mitigare rischi per salute, sicurezza o proprietà in un prodotto regolamentato?",
  publicAuthorityOrPublicService: "L'organizzazione è un'autorità pubblica o fornisce un servizio pubblico?",
  companySize: "L'organizzazione rientra tra PMI, start-up o small mid-cap?",
  officialSimplifiedFormAvailable: "È disponibile il modello semplificato ufficiale della Commissione?",
});

const bool = value => value === true || value === false ? value : null;
const isRecord = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const providerRole = role => role === "provider" || role === "both";
const deployerRole = role => role === "deployer" || role === "both";

function temporal(rule, status, asOf) {
  if (rule.appliesFrom && asOf < rule.appliesFrom &&
      ["applicable", "review_required", "conditional"].includes(status)) {
    return "not_yet_applicable";
  }
  if (rule.deadline && asOf > rule.deadline && status === "applicable") {
    return "deadline_passed";
  }
  return status;
}

function result(ruleId, status, reason, {
  missingFacts = [],
  basis = {},
  asOf,
  review = false,
} = {}) {
  const rule = getNormativeRule(ruleId);
  if (!rule) throw new Error("Regola normativa non registrata: " + ruleId);
  const finalStatus = temporal(rule, status, asOf);
  const missing = [...new Set(missingFacts)];
  const questionKey = missing.find(key => QUESTIONS[key]);
  return {
    ruleId,
    title: rule.title,
    status: finalStatus,
    reason,
    missingFacts: missing,
    nextQuestion: questionKey ? { key: questionKey, prompt: QUESTIONS[questionKey] } : null,
    factBasis: basis,
    evidenceStatus: Object.keys(basis).length ? "declared" : "missing",
    sourceIds: rule.sourceIds,
    provisions: rule.provisions,
    appliesFrom: rule.appliesFrom || null,
    deadline: rule.deadline || null,
    requiresHumanReview: review || ["review_required", "conditional", "deadline_passed", "needs_information"].includes(finalStatus),
    legalConclusion: false,
    registryVersion: NORMATIVE_REGISTRY_VERSION,
    evaluatedAt: asOf,
  };
}

function evaluateLiteracy(role, asOf) {
  const basis = { role };
  if (!["provider", "deployer", "both"].includes(role)) {
    return result("ai-literacy", "needs_information", "Il ruolo dell'organizzazione non è ancora definito.", {
      missingFacts: ["role"], basis: role === "unknown" ? {} : basis, asOf,
    });
  }
  return result("ai-literacy", "applicable", "Le misure di alfabetizzazione IA riguardano provider e deployer; devono essere proporzionate a persone, competenze e contesto.", { basis, asOf });
}

function evaluateProhibited(role, facts, asOf) {
  const generated = bool(facts.generatesSyntheticContent);
  const basis = { role };
  if (!["provider", "deployer", "both"].includes(role)) {
    return result("prohibited-non-consensual-material", "needs_information", "Definire prima il ruolo dell'organizzazione.", { missingFacts: ["role"], asOf });
  }
  if (generated === false) {
    return result("prohibited-non-consensual-material", "not_applicable", "È stato dichiarato che il sistema non genera contenuti sintetici; il controllo specifico su questi contenuti non risulta attivato.", { basis: { ...basis, generatesSyntheticContent: false }, asOf });
  }
  if (generated === null) {
    return result("prohibited-non-consensual-material", "needs_information", "Occorre prima sapere se il sistema genera contenuti sintetici.", { missingFacts: ["generatesSyntheticContent"], basis, asOf });
  }
  basis.generatesSyntheticContent = true;
  if (providerRole(role)) {
    const intended = bool(facts.intendedPurposeProhibited);
    const foreseeable = bool(facts.reasonablyForeseeableReproducible);
    const safeguards = bool(facts.adequateSafeguards);
    if (intended === true || (foreseeable === true && safeguards === false)) {
      return result("prohibited-non-consensual-material", "review_required", "Le dichiarazioni indicano una possibile condizione vietata per il provider. Sospendere la decisione di immissione sul mercato o messa in servizio e sottoporre il caso a verifica umana.", {
        basis: { ...basis, intendedPurposeProhibited: intended, reasonablyForeseeableReproducible: foreseeable, adequateSafeguards: safeguards },
        asOf, review: true,
      });
    }
    if (intended === false && foreseeable === false) {
      return result("prohibited-non-consensual-material", "not_applicable", "Le finalità dichiarate e gli esiti ragionevolmente prevedibili non indicano il caso vietato; mantenere la valutazione documentata e rivalutarla se cambia il sistema.", {
        basis: { ...basis, intendedPurposeProhibited: intended, reasonablyForeseeableReproducible: foreseeable }, asOf,
      });
    }
    if (intended === false && foreseeable === true && safeguards === true) {
      return result("prohibited-non-consensual-material", "not_applicable", "È stato dichiarato che l'esito è prevedibile ma sono presenti salvaguardie adeguate; occorre comunque documentarne efficacia e copertura.", {
        basis: { ...basis, intendedPurposeProhibited: intended, reasonablyForeseeableReproducible: foreseeable, adequateSafeguards: safeguards }, asOf, review: true,
      });
    }
    const missing = [];
    if (intended === null) missing.push("intendedPurposeProhibited");
    if (foreseeable === null) missing.push("reasonablyForeseeableReproducible");
    if (foreseeable === true && safeguards === null) missing.push("adequateSafeguards");
    return result("prohibited-non-consensual-material", "needs_information", "Per il provider occorre verificare finalità prevista, prevedibilità e riproducibilità degli esiti e, quando pertinente, salvaguardie tecniche.", {
      missingFacts: missing, basis: { ...basis, intendedPurposeProhibited: intended, reasonablyForeseeableReproducible: foreseeable, adequateSafeguards: safeguards }, asOf,
    });
  }
  const deployerUse = bool(facts.deployerUseProhibited);
  if (deployerUse === true) {
    return result("prohibited-non-consensual-material", "review_required", "È stato dichiarato un uso per la finalità vietata. Bloccare l'uso e richiedere verifica umana.", { basis: { ...basis, deployerUseProhibited: true }, asOf, review: true });
  }
  if (deployerUse === false) {
    return result("prohibited-non-consensual-material", "not_applicable", "È stato dichiarato che il deployer non usa il sistema per la finalità vietata.", { basis: { ...basis, deployerUseProhibited: false }, asOf });
  }
  return result("prohibited-non-consensual-material", "needs_information", "Per il deployer occorre chiarire la finalità concreta di utilizzo.", { missingFacts: ["deployerUseProhibited"], basis, asOf });
}

function evaluateBias(role, facts, asOf) {
  const used = bool(facts.usesSpecialCategoryDataForBias);
  const basis = { role };
  if (!["provider", "deployer", "both"].includes(role)) {
    return result("bias-detection-special-data", "needs_information", "Definire il ruolo dell'organizzazione.", { missingFacts: ["role"], asOf });
  }
  if (used === false) {
    return result("bias-detection-special-data", "not_applicable", "È stato dichiarato che non vengono trattate categorie particolari per rilevare o correggere bias.", { basis: { ...basis, usesSpecialCategoryDataForBias: false }, asOf });
  }
  if (used === null) {
    return result("bias-detection-special-data", "needs_information", "Verificare se il trattamento di categorie particolari è effettivamente previsto per la rilevazione o correzione di bias.", { missingFacts: ["usesSpecialCategoryDataForBias"], basis, asOf });
  }
  const necessary = bool(facts.strictlyNecessary);
  const alternatives = bool(facts.alternativeDataIneffective);
  const safeguards = bool(facts.safeguardsInPlace);
  const fullBasis = { ...basis, usesSpecialCategoryDataForBias: true, strictlyNecessary: necessary, alternativeDataIneffective: alternatives, safeguardsInPlace: safeguards };
  if (necessary === false || alternatives === false || safeguards === false) {
    return result("bias-detection-special-data", "review_required", "Una o più condizioni dell'art. 4a risultano non soddisfatte. Non fare affidamento su questa specifica previsione senza una diversa base giuridica e una verifica GDPR.", { basis: fullBasis, asOf, review: true });
  }
  const missing = [];
  if (necessary === null) missing.push("strictlyNecessary");
  if (alternatives === null) missing.push("alternativeDataIneffective");
  if (safeguards === null) missing.push("safeguardsInPlace");
  if (missing.length) {
    return result("bias-detection-special-data", "needs_information", "La possibilità eccezionale prevista dall'art. 4a dipende da stretta necessità, inefficacia delle alternative e garanzie documentate.", { missingFacts: missing, basis: fullBasis, asOf });
  }
  return result("bias-detection-special-data", "conditional", "Le condizioni dichiarate sono presenti; l'uso resta eccezionale, limitato e soggetto alla verifica della base giuridica GDPR e delle garanzie effettive.", { basis: fullBasis, asOf, review: true });
}

function evaluateAnnex(ruleId, scenario, expectedScenario, asOf) {
  if (!["annex1", "annex3", "other"].includes(scenario)) {
    return result(ruleId, "needs_information", "Lo screening della finalità prevista non è stato completato.", { missingFacts: ["scenario"], asOf });
  }
  if (scenario !== expectedScenario) {
    return result(ruleId, "not_applicable", "Lo screening dichiarato non individua un caso di questo specifico allegato; non equivale a una classificazione legale complessiva.", { basis: { scenario }, asOf });
  }
  return result(ruleId, "review_required", "Lo screening indica un possibile caso dell'allegato. La classificazione e le eccezioni devono essere validate da una persona competente.", { basis: { scenario }, asOf, review: true });
}

function evaluateLegacyMarking(role, facts, asOf) {
  if (!["provider", "deployer", "both"].includes(role)) {
    return result("legacy-synthetic-marking", "needs_information", "Definire il ruolo dell'organizzazione.", { missingFacts: ["role"], asOf });
  }
  if (!providerRole(role)) {
    return result("legacy-synthetic-marking", "not_applicable", "La disposizione transitoria è rivolta ai provider.", { basis: { role }, asOf });
  }
  const generated = bool(facts.generatesSyntheticContent);
  if (generated === false) return result("legacy-synthetic-marking", "not_applicable", "È stato dichiarato che il sistema non genera contenuti sintetici.", { basis: { role, generatesSyntheticContent: false }, asOf });
  if (generated === null) return result("legacy-synthetic-marking", "needs_information", "Occorre sapere se il sistema genera audio, immagini, video o testi sintetici.", { missingFacts: ["generatesSyntheticContent"], basis: { role }, asOf });
  const legacy = bool(facts.placedOnMarketBefore2026_08_02);
  if (legacy === false) return result("legacy-synthetic-marking", "not_applicable", "Il sistema non risulta immesso sul mercato prima del 2 agosto 2026; non si applica questa specifica transizione.", { basis: { role, generatesSyntheticContent: true, placedOnMarketBefore2026_08_02: false }, asOf });
  if (legacy === null) return result("legacy-synthetic-marking", "needs_information", "Verificare la data di immissione sul mercato del sistema.", { missingFacts: ["placedOnMarketBefore2026_08_02"], basis: { role, generatesSyntheticContent: true }, asOf });
  return result("legacy-synthetic-marking", "applicable", "Il sistema generativo risulta già sul mercato prima del 2 agosto 2026; verificare le evidenze delle misure adottate entro il 2 dicembre 2026.", { basis: { role, generatesSyntheticContent: true, placedOnMarketBefore2026_08_02: true }, asOf, review: true });
}

function evaluateSafetyComponent(scenario, facts, asOf) {
  const safety = bool(facts.safetyComponent);
  if (scenario === "annex1" || safety === true) {
    return result("high-risk-safety-component-definition", "review_required", "Le dichiarazioni indicano una possibile funzione di sicurezza. Verificare destinazione d'uso, rischio per salute/sicurezza/proprietà e legislazione di prodotto; la sola integrazione non basta.", { basis: { scenario, safetyComponent: safety }, asOf, review: true });
  }
  if (safety === false || scenario === "annex3" || scenario === "other") {
    return result("high-risk-safety-component-definition", "not_applicable", "Le informazioni dichiarate non indicano una funzione di sicurezza ai sensi dell'art. 6(1). Rivalutare se cambiano finalità o funzione.", { basis: { scenario, safetyComponent: safety }, asOf });
  }
  return result("high-risk-safety-component-definition", "needs_information", "Occorre chiarire se il sistema svolge una funzione di sicurezza in un prodotto regolamentato.", { missingFacts: ["safetyComponent"], basis: { scenario }, asOf });
}

function evaluateSimplifiedDocumentation(role, scenario, facts, asOf) {
  if (!providerRole(role)) {
    return result("high-risk-simplified-documentation", role === "unknown" ? "needs_information" : "not_applicable", "La modalità semplificata riguarda la documentazione tecnica del provider.", { missingFacts: role === "unknown" ? ["role"] : [], basis: role === "unknown" ? {} : { role }, asOf });
  }
  if (scenario === "other") return result("high-risk-simplified-documentation", "not_applicable", "Lo screening non individua un sistema ad alto rischio degli allegati I o III.", { basis: { role, scenario }, asOf });
  if (!["annex1", "annex3"].includes(scenario)) return result("high-risk-simplified-documentation", "needs_information", "Prima occorre completare lo screening di alto rischio.", { missingFacts: ["scenario"], basis: { role }, asOf });
  const size = facts.companySize;
  if (!["sme", "startup", "smc"].includes(size)) {
    return result("high-risk-simplified-documentation", size === "other" ? "not_applicable" : "needs_information", "La possibile modalità semplificata dipende dalla dimensione dell'impresa.", { missingFacts: size ? [] : ["companySize"], basis: { role, scenario }, asOf });
  }
  const formAvailable = bool(facts.officialSimplifiedFormAvailable);
  return result("high-risk-simplified-documentation", "conditional", "L'impresa rientra nella categoria dimensionale prevista; verificare la disponibilità e i requisiti del modello ufficiale della Commissione prima di utilizzarlo.", {
    missingFacts: formAvailable === null ? ["officialSimplifiedFormAvailable"] : [],
    basis: { role, scenario, companySize: size, officialSimplifiedFormAvailable: formAvailable },
    asOf, review: true,
  });
}

function evaluateFria(role, scenario, facts, asOf) {
  if (!deployerRole(role)) {
    return result("fria-dpia-cross-reference", role === "unknown" ? "needs_information" : "not_applicable", "La FRIA riguarda il deployer nei casi previsti dall'art. 27.", { missingFacts: role === "unknown" ? ["role"] : [], basis: role === "unknown" ? {} : { role }, asOf });
  }
  const publicService = bool(facts.publicAuthorityOrPublicService);
  if (publicService === false) return result("fria-dpia-cross-reference", "not_applicable", "È stato dichiarato che l'organizzazione non è un'autorità pubblica né fornisce un servizio pubblico; verificare comunque eventuali altre condizioni dell'art. 27.", { basis: { role, publicAuthorityOrPublicService: false }, asOf });
  if (publicService === null) return result("fria-dpia-cross-reference", "needs_information", "Verificare se l'organizzazione è un'autorità pubblica o fornisce un servizio pubblico.", { missingFacts: ["publicAuthorityOrPublicService"], basis: { role }, asOf });
  if (scenario === "annex3") {
    return result("fria-dpia-cross-reference", "review_required", "Possibile FRIA per deployer pubblico/fornitore di servizio pubblico. Verificare l'applicabilità dell'art. 27 e il calendario del sistema dell'allegato III.", { basis: { role, publicAuthorityOrPublicService: true, scenario }, asOf, review: true });
  }
  if (scenario === "annex1") {
    return result("fria-dpia-cross-reference", "review_required", "Possibile FRIA per deployer pubblico/fornitore di servizio pubblico. Verificare l'applicabilità dell'art. 27 e il calendario del sistema dell'allegato I.", { basis: { role, publicAuthorityOrPublicService: true, scenario }, asOf, review: true });
  }
  if (scenario === "other") return result("fria-dpia-cross-reference", "not_applicable", "Lo screening non individua un sistema ad alto rischio degli allegati I o III.", { basis: { role, publicAuthorityOrPublicService: true, scenario }, asOf });
  return result("fria-dpia-cross-reference", "needs_information", "Completare lo screening di classificazione del sistema.", { missingFacts: ["scenario"], basis: { role, publicAuthorityOrPublicService: true }, asOf });
}

export function evaluateNormativeRules({
  role = "unknown",
  scenario = "unknown",
  facts = {},
  asOf = NORMATIVE_REGISTRY_REVIEWED_AT,
} = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf) || Number.isNaN(Date.parse(asOf))) {
    throw new TypeError("La data di valutazione deve essere nel formato YYYY-MM-DD.");
  }
  if (!isRecord(facts)) throw new TypeError("I fatti dichiarati devono essere un oggetto.");
  const normalizedRole = ["provider", "deployer", "both"].includes(role) ? role : "unknown";
  const normalizedScenario = ["annex1", "annex3", "other"].includes(scenario) ? scenario : "unknown";
  const evaluations = [
    evaluateLiteracy(normalizedRole, asOf),
    evaluateProhibited(normalizedRole, facts, asOf),
    evaluateBias(normalizedRole, facts, asOf),
    evaluateAnnex("high-risk-annex-iii", normalizedScenario, "annex3", asOf),
    evaluateAnnex("high-risk-annex-i", normalizedScenario, "annex1", asOf),
    evaluateSafetyComponent(normalizedScenario, facts, asOf),
    evaluateLegacyMarking(normalizedRole, facts, asOf),
    evaluateSimplifiedDocumentation(normalizedRole, normalizedScenario, facts, asOf),
    evaluateFria(normalizedRole, normalizedScenario, facts, asOf),
  ];
  const counts = evaluations.reduce((acc, item) => {
    acc[item.status] = (acc[item.status] || 0) + 1;
    return acc;
  }, {});
  const nextQuestion = evaluations.find(item => item.nextQuestion)?.nextQuestion || null;
  return {
    registryVersion: NORMATIVE_REGISTRY_VERSION,
    evaluatedAt: asOf,
    role: normalizedRole,
    scenario: normalizedScenario,
    counts,
    evaluations,
    nextQuestion,
    legalConclusion: false,
    note: "Valutazione deterministica preliminare basata su fatti dichiarati. Non equivale a parere legale, verifica delle evidenze o attestazione di conformità.",
  };
}
