import {
  NORMATIVE_REGISTRY_VERSION,
  getNormativeRule,
} from "./normative-registry.js";

export const NORMATIVE_ENGINE_VERSION = "1.2.0";

const QUESTIONS = Object.freeze({
  role: "Per questo sistema, l'organizzazione ne determina la finalità o lo immette sul mercato (provider), lo utilizza (deployer), oppure svolge entrambi i ruoli?",
  scenario: "Qual è la finalità prevista del sistema rispetto agli ambiti degli Allegati I e III?",
  generatesOrManipulatesRelevantMaterial: "Il sistema genera o manipola immagini, video, audio o materiali riconducibili alle fattispecie dell'art. 5(1)(ba) o (bb)?",
  intendedPurposeProhibited: "La finalità prevista include la generazione o manipolazione di materiale intimo o sessualmente esplicito realistico relativo a persone identificabili senza consenso?",
  reasonablyForeseeableReproducible: "Un risultato di questo tipo è ragionevolmente prevedibile e riproducibile con il sistema?",
  adequateSafeguards: "Sono presenti salvaguardie tecniche adeguate per impedire tali risultati?",
  deployerUseProhibited: "L'organizzazione intende utilizzare il sistema per generare o manipolare tale materiale?",
  usesSpecialCategoryDataForBias: "Per rilevare o correggere bias vengono trattati dati personali appartenenti a categorie particolari?",
  biasProcessingRole: "Per questa specifica attività di rilevazione o correzione dei bias, l'organizzazione agisce come provider, deployer o in entrambi i ruoli?",
  highRiskClassification: "Una valutazione documentata ha confermato che il sistema è ad alto rischio ai sensi dell'AI Act?",
  biasLikelyHarm: "Il bias da rilevare può incidere su salute o sicurezza, diritti fondamentali o discriminazione vietata?",
  strictlyNecessary: "Il trattamento di questi dati è strettamente necessario per rilevare o correggere il bias?",
  alternativeDataIneffective: "È documentato che dati sintetici, anonimi o altri dati non consentono di raggiungere efficacemente l'obiettivo?",
  rightsAndFreedomsSafeguards: "Sono documentate garanzie appropriate per i diritti e le libertà delle persone interessate?",
  reuseRestrictionsAndPseudonymization: "Sono applicate limitazioni tecniche al riutilizzo e misure di sicurezza e privacy allo stato dell'arte, inclusa la pseudonimizzazione?",
  accessControlsAndConfidentiality: "Sono documentati controlli rigorosi degli accessi e obblighi di riservatezza per le persone autorizzate?",
  noThirdPartyAccessOrTransfer: "I dati non sono trasmessi, trasferiti o resi accessibili ad altre parti?",
  deletionAfterPurposeOrRetention: "I dati sono cancellati quando il bias è corretto o termina il periodo di conservazione, se precedente?",
  recordsOfProcessingRationale: "Il registro dei trattamenti documenta perché il trattamento è strettamente necessario e perché altre tipologie di dati non sono efficaci?",
  placedOnMarketBefore2026_08_02: "Il sistema generativo era già stato immesso sul mercato prima del 2 agosto 2026?",
  systemItselfIsRegulatedProduct: "Il sistema IA è esso stesso un prodotto disciplinato da una normativa UE di armonizzazione elencata nell'allegato I?",
  safetyComponent: "Il sistema IA è destinato a essere usato come componente di sicurezza di un prodotto?",
  solelyNonSafetyUse: "Il sistema è utilizzato esclusivamente per aspetti non legati alla sicurezza, come assistenza, ottimizzazione, efficienza, automazione, comodità o controllo qualità?",
  failureEndangersHealthSafety: "Il guasto o malfunzionamento del sistema può mettere in pericolo la salute o la sicurezza?",
  annexIProductRegimeApplies: "Il prodotto, o il prodotto che incorpora il componente di sicurezza, rientra in una normativa UE di armonizzazione elencata nell'allegato I?",
  thirdPartyConformityAssessmentRequired: "Quella normativa di prodotto richiede una valutazione di conformità da parte di un organismo terzo per l'immissione sul mercato o la messa in servizio?",
  thirdPartyAssessmentOnlyNonSafetyRisks: "La valutazione di conformità da parte di terzi è richiesta esclusivamente per rischi diversi da quelli per salute e sicurezza, ad esempio radiofrequenze o interferenze senza impatto sulla salute?",
  publicAuthorityOrPublicService: "L'organizzazione è un'autorità pubblica o fornisce un servizio pubblico?",
  annex3Point2: "Il sistema rientra nell'area dell'Allegato III, punto 2, relativa alle infrastrutture critiche?",
  annex3Point5bOr5c: "Il sistema rientra nei casi dell'Allegato III, punto 5(b) o 5(c), relativi a merito creditizio o assicurazioni vita/salute?",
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
    engineVersion: NORMATIVE_ENGINE_VERSION,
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
  if (!["provider", "deployer", "both"].includes(role)) {
    return result("prohibited-non-consensual-material", "needs_information", "Definire prima il ruolo dell'organizzazione.", { missingFacts: ["role"], asOf });
  }
  const relevant = bool(facts.generatesOrManipulatesRelevantMaterial);
  if (relevant === false) {
    return result("prohibited-non-consensual-material", "not_applicable", "È stato dichiarato che il sistema non genera né manipola i materiali considerati dall'art. 5(1)(ba) e (bb).", {
      basis: { role, generatesOrManipulatesRelevantMaterial: false }, asOf,
    });
  }
  if (relevant === null) {
    return result("prohibited-non-consensual-material", "needs_information", "Occorre chiarire se il sistema genera o manipola i materiali descritti dalla norma.", {
      missingFacts: ["generatesOrManipulatesRelevantMaterial"], basis: { role }, asOf,
    });
  }

  const basis = { role, generatesOrManipulatesRelevantMaterial: true };
  const missing = [];
  let providerRisk = false;
  let providerClear = true;
  let deployerRisk = false;
  let deployerClear = true;

  if (providerRole(role)) {
    const intended = bool(facts.intendedPurposeProhibited);
    const foreseeable = bool(facts.reasonablyForeseeableReproducible);
    const safeguards = bool(facts.adequateSafeguards);
    basis.intendedPurposeProhibited = intended;
    basis.reasonablyForeseeableReproducible = foreseeable;
    basis.adequateSafeguards = safeguards;
    providerRisk = intended === true || (foreseeable === true && safeguards === false);
    providerClear = intended === false &&
      (foreseeable === false || (foreseeable === true && safeguards === true));
    if (intended === null) missing.push("intendedPurposeProhibited");
    if (foreseeable === null) missing.push("reasonablyForeseeableReproducible");
    if (foreseeable === true && safeguards === null) missing.push("adequateSafeguards");
  }

  if (deployerRole(role)) {
    const deployerUse = bool(facts.deployerUseProhibited);
    basis.deployerUseProhibited = deployerUse;
    deployerRisk = deployerUse === true;
    deployerClear = deployerUse === false;
    if (deployerUse === null) missing.push("deployerUseProhibited");
  }

  if (providerRisk || deployerRisk) {
    return result("prohibited-non-consensual-material", "review_required", "Le dichiarazioni indicano una possibile condizione vietata per il provider o un uso vietato da parte del deployer. Sospendere la decisione o l'uso interessato e richiedere verifica umana.", {
      basis, asOf, review: true,
    });
  }
  if (missing.length) {
    return result("prohibited-non-consensual-material", "needs_information", "Le condizioni per provider e deployer sono distinte: completare solo le informazioni pertinenti ai ruoli effettivamente svolti.", {
      missingFacts: missing, basis, asOf,
    });
  }
  if (providerClear && deployerClear) {
    return result("prohibited-non-consensual-material", "not_applicable", "Le finalità del provider e l'uso dichiarato dal deployer non indicano le condizioni vietate; conservare le motivazioni e rivalutare se cambiano sistema o uso.", {
      basis, asOf,
    });
  }
  return result("prohibited-non-consensual-material", "needs_information", "Le condizioni di applicabilità non sono state determinate.", { basis, asOf });
}
function evaluateBias(role, scenario, facts, asOf) {
  if (!["provider", "deployer", "both"].includes(role)) {
    return result("bias-detection-special-data", "needs_information", "Definire prima il ruolo dell'organizzazione.", { missingFacts: ["role"], asOf });
  }
  const used = bool(facts.usesSpecialCategoryDataForBias);
  const basis = { role, scenario };
  if (used === false) {
    return result("bias-detection-special-data", "not_applicable", "È stato dichiarato che non vengono trattate categorie particolari per rilevare o correggere bias.", {
      basis: { ...basis, usesSpecialCategoryDataForBias: false }, asOf,
    });
  }
  if (used === null) {
    return result("bias-detection-special-data", "needs_information", "Verificare se il trattamento di categorie particolari è previsto per la rilevazione o correzione di bias.", {
      missingFacts: ["usesSpecialCategoryDataForBias"], basis, asOf,
    });
  }

  let processingRole = role;
  if (role === "both") {
    processingRole = facts.biasProcessingRole;
    if (!["provider", "deployer", "both"].includes(processingRole)) {
      return result("bias-detection-special-data", "needs_information", "Poiché l'organizzazione svolge entrambi i ruoli, occorre identificare il ruolo in cui avviene questa specifica attività di trattamento.", {
        missingFacts: ["biasProcessingRole"], basis: { ...basis, usesSpecialCategoryDataForBias: true }, asOf,
      });
    }
  }

  const providerProcessing = providerRole(processingRole);
  const deployerProcessing = deployerRole(processingRole);
  if (providerProcessing && !["annex1", "annex3", "other"].includes(scenario)) {
    return result("bias-detection-special-data", "needs_information", "Completare lo screening della finalità prima di stabilire se il provider opera su un sistema ad alto rischio.", {
      missingFacts: ["scenario"], basis: { ...basis, usesSpecialCategoryDataForBias: true, biasProcessingRole: processingRole }, asOf,
    });
  }

  const highRiskCandidate = providerProcessing && ["annex1", "annex3"].includes(scenario);
  const highRiskClassification = facts.highRiskClassification;
  if (highRiskCandidate && !["confirmed_high_risk", "confirmed_not_high_risk"].includes(highRiskClassification)) {
    return result("bias-detection-special-data", "needs_information", "Per il provider di un possibile sistema degli Allegati I o III occorre una classificazione ad alto rischio documentata prima di scegliere il paragrafo applicabile dell'art. 4a.", {
      missingFacts: ["highRiskClassification"],
      basis: { ...basis, usesSpecialCategoryDataForBias: true, biasProcessingRole: processingRole },
      asOf,
    });
  }

  const highRiskProvider = highRiskCandidate && highRiskClassification === "confirmed_high_risk";
  const paragraphOneApplies = highRiskProvider;
  // Article 4a(2) also applies to deployers of high-risk systems. Where the
  // same organisation acts as both provider and deployer, both routes apply.
  const paragraphTwoApplies = deployerProcessing || (providerProcessing && !highRiskProvider);
  const harm = bool(facts.biasLikelyHarm);
  const necessary = bool(facts.strictlyNecessary);
  const alternatives = bool(facts.alternativeDataIneffective);
  const safeguards = {
    rightsAndFreedomsSafeguards: bool(facts.rightsAndFreedomsSafeguards),
    reuseRestrictionsAndPseudonymization: bool(facts.reuseRestrictionsAndPseudonymization),
    accessControlsAndConfidentiality: bool(facts.accessControlsAndConfidentiality),
    noThirdPartyAccessOrTransfer: bool(facts.noThirdPartyAccessOrTransfer),
    deletionAfterPurposeOrRetention: bool(facts.deletionAfterPurposeOrRetention),
    recordsOfProcessingRationale: bool(facts.recordsOfProcessingRationale),
  };
  const fullBasis = {
    ...basis,
    usesSpecialCategoryDataForBias: true,
    biasProcessingRole: processingRole,
    highRiskClassification: highRiskCandidate ? highRiskClassification : null,
    paragraphOneApplies,
    paragraphTwoApplies,
    biasLikelyHarm: paragraphTwoApplies ? harm : null,
    strictlyNecessary: necessary,
    alternativeDataIneffective: alternatives,
    ...safeguards,
  };

  if (paragraphTwoApplies && harm === false) {
    return result("bias-detection-special-data", "review_required", "Per i casi dell'art. 4a(2), il bias deve poter incidere su salute/sicurezza, diritti fondamentali o discriminazione vietata. La condizione è stata dichiarata assente.", {
      basis: fullBasis, asOf, review: true,
    });
  }
  if (necessary === false || alternatives === false || Object.values(safeguards).includes(false)) {
    return result("bias-detection-special-data", "review_required", "Una o più condizioni cumulative dell'art. 4a(1), lettere da a) a f), o le garanzie per i diritti e le libertà non risultano soddisfatte. Non fare affidamento su questa specifica previsione senza una diversa base giuridica e una verifica GDPR.", {
      basis: fullBasis, asOf, review: true,
    });
  }

  const missing = [];
  if (paragraphTwoApplies && harm === null) missing.push("biasLikelyHarm");
  if (necessary === null) missing.push("strictlyNecessary");
  if (alternatives === null) missing.push("alternativeDataIneffective");
  for (const key of Object.keys(safeguards)) if (safeguards[key] === null) missing.push(key);
  if (missing.length) {
    return result("bias-detection-special-data", "needs_information", "La possibilità eccezionale richiede tutte le condizioni cumulative dell'art. 4a(1); per l'art. 4a(2) occorre inoltre la soglia relativa a salute, sicurezza, diritti fondamentali o discriminazione. Le condizioni sono valutate separatamente.", {
      missingFacts: missing, basis: fullBasis, asOf,
    });
  }
  return result("bias-detection-special-data", "conditional", "Le condizioni dichiarate per il paragrafo applicabile risultano presenti; l'uso resta eccezionale e richiede verifica della base giuridica GDPR, delle garanzie effettive e delle evidenze.", {
    basis: fullBasis, asOf, review: true,
  });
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

function evaluateSafetyComponent(role, scenario, facts, asOf) {
  if (role === "unknown") {
    return result("high-risk-safety-component-definition", "needs_information", "Definire prima il ruolo dell'organizzazione: la classificazione ai sensi dell'art. 6(1) riguarda il provider.", {
      missingFacts: ["role"], basis: { scenario }, asOf,
    });
  }
  if (!providerRole(role)) {
    return result("high-risk-safety-component-definition", "not_applicable", "La regola di classificazione dell'art. 6(1) è riferita al provider; gli obblighi del deployer sono valutati separatamente.", {
      basis: { role, scenario }, asOf,
    });
  }

  const systemProduct = bool(facts.systemItselfIsRegulatedProduct);
  if (systemProduct === null) {
    return result("high-risk-safety-component-definition", "needs_information", "Chiarire se il sistema IA è esso stesso un prodotto disciplinato da una normativa UE di armonizzazione dell'allegato I.", {
      missingFacts: ["systemItselfIsRegulatedProduct"], basis: { role, scenario }, asOf,
    });
  }

  let conditionA = systemProduct === true;
  const basis = { role, scenario, systemItselfIsRegulatedProduct: systemProduct };
  if (!conditionA) {
    const safety = bool(facts.safetyComponent);
    const failure = bool(facts.failureEndangersHealthSafety);
    const solelyNonSafety = bool(facts.solelyNonSafetyUse);
    if (failure === true) {
      conditionA = true;
    } else if (safety === true) {
      if (solelyNonSafety === false) conditionA = true;
      else if (solelyNonSafety === true && failure === false) conditionA = false;
      else if (solelyNonSafety === true && failure === null) {
        return result("high-risk-safety-component-definition", "needs_information", "La funzione sembra non legata alla sicurezza; verificare se il suo guasto o malfunzionamento metterebbe comunque in pericolo salute o sicurezza ai sensi dell'art. 6(1b).", {
          missingFacts: ["failureEndangersHealthSafety"], basis: { ...basis, safetyComponent: safety, solelyNonSafetyUse: solelyNonSafety }, asOf,
        });
      } else {
        return result("high-risk-safety-component-definition", "needs_information", "Chiarire se l'uso del sistema è esclusivamente non legato alla sicurezza ai sensi dell'art. 6(1a).", {
          missingFacts: ["solelyNonSafetyUse"], basis: { ...basis, safetyComponent: safety, failureEndangersHealthSafety: failure }, asOf,
        });
      }
    } else if (safety === false) {
      if (failure === false) conditionA = false;
      else if (failure === null) {
        return result("high-risk-safety-component-definition", "needs_information", "Anche se non è stato dichiarato un ruolo di componente di sicurezza, occorre verificare se un guasto o malfunzionamento metterebbe in pericolo salute o sicurezza ai sensi dell'art. 6(1b).", {
          missingFacts: ["failureEndangersHealthSafety"], basis: { ...basis, safetyComponent: false }, asOf,
        });
      }
    } else {
      return result("high-risk-safety-component-definition", "needs_information", "Chiarire se il sistema è destinato a essere usato come componente di sicurezza di un prodotto.", {
        missingFacts: ["safetyComponent"], basis, asOf,
      });
    }
    basis.safetyComponent = safety;
    basis.solelyNonSafetyUse = safety === true ? solelyNonSafety : null;
    basis.failureEndangersHealthSafety = failure;
  }

  if (!conditionA) {
    return result("high-risk-safety-component-definition", "not_applicable", "Non risultano soddisfatte le condizioni relative al prodotto stesso o alla funzione di sicurezza previste dall'art. 6(1)(a), tenuto conto delle esclusioni e della regola dell'art. 6(1b).", {
      basis: { ...basis, conditionA: false }, asOf,
    });
  }

  const productRegime = bool(facts.annexIProductRegimeApplies);
  if (productRegime === false) {
    return result("high-risk-safety-component-definition", "not_applicable", "Il prodotto non risulta coperto dalla legislazione di armonizzazione dell'Unione elencata nell'allegato I.", {
      basis: { ...basis, conditionA: true, annexIProductRegimeApplies: false }, asOf,
    });
  }
  if (productRegime === null) {
    return result("high-risk-safety-component-definition", "needs_information", "Verificare la specifica normativa di armonizzazione dell'allegato I applicabile al prodotto.", {
      missingFacts: ["annexIProductRegimeApplies"], basis: { ...basis, conditionA: true }, asOf,
    });
  }

  const thirdParty = bool(facts.thirdPartyConformityAssessmentRequired);
  if (thirdParty === false) {
    return result("high-risk-safety-component-definition", "not_applicable", "La normativa di prodotto non richiede una valutazione di conformità da parte di terzi; manca la condizione dell'art. 6(1)(b).", {
      basis: { ...basis, conditionA: true, annexIProductRegimeApplies: true, thirdPartyConformityAssessmentRequired: false }, asOf,
    });
  }
  if (thirdParty === null) {
    return result("high-risk-safety-component-definition", "needs_information", "Verificare se la normativa di prodotto richiede una valutazione di conformità da parte di un organismo terzo.", {
      missingFacts: ["thirdPartyConformityAssessmentRequired"], basis: { ...basis, conditionA: true, annexIProductRegimeApplies: true }, asOf,
    });
  }

  const nonSafetyOnly = bool(facts.thirdPartyAssessmentOnlyNonSafetyRisks);
  if (nonSafetyOnly === true) {
    return result("high-risk-safety-component-definition", "not_applicable", "La valutazione di conformità da parte di terzi è richiesta esclusivamente per rischi diversi da salute e sicurezza; l'art. 6(1c) esclude il soddisfacimento della condizione dell'art. 6(1)(b).", {
      basis: { ...basis, conditionA: true, annexIProductRegimeApplies: true, thirdPartyConformityAssessmentRequired: true, thirdPartyAssessmentOnlyNonSafetyRisks: true }, asOf,
    });
  }
  if (nonSafetyOnly === null) {
    return result("high-risk-safety-component-definition", "needs_information", "Verificare se la valutazione di conformità da parte di terzi riguarda esclusivamente rischi diversi da salute e sicurezza ai sensi dell'art. 6(1c).", {
      missingFacts: ["thirdPartyAssessmentOnlyNonSafetyRisks"], basis: { ...basis, conditionA: true, annexIProductRegimeApplies: true, thirdPartyConformityAssessmentRequired: true }, asOf,
    });
  }

  return result("high-risk-safety-component-definition", "review_required", "Le condizioni dichiarate dell'art. 6(1)(a) e (b) risultano presenti e non ricorre l'esclusione dell'art. 6(1c). La classificazione ad alto rischio richiede verifica della normativa di prodotto, della documentazione di conformità e delle eccezioni applicabili.", {
    basis: { ...basis, conditionA: true, annexIProductRegimeApplies: true, thirdPartyConformityAssessmentRequired: true, thirdPartyAssessmentOnlyNonSafetyRisks: false }, asOf, review: true,
  });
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
    return result("fria-dpia-cross-reference", role === "unknown" ? "needs_information" : "not_applicable", "La FRIA riguarda il deployer nei casi specifici dell'art. 27.", {
      missingFacts: role === "unknown" ? ["role"] : [], basis: role === "unknown" ? {} : { role }, asOf,
    });
  }
  if (scenario === "annex1" || scenario === "other") {
    return result("fria-dpia-cross-reference", "not_applicable", "L'art. 27 riguarda i sistemi ad alto rischio dell'Allegato III, non i sistemi dell'Allegato I; verificare comunque eventuali altri obblighi di valutazione d'impatto.", {
      basis: { role, scenario }, asOf,
    });
  }
  if (scenario !== "annex3") {
    return result("fria-dpia-cross-reference", "needs_information", "Completare lo screening per l'Allegato III.", {
      missingFacts: ["scenario"], basis: { role }, asOf,
    });
  }

  const point2 = bool(facts.annex3Point2);
  if (point2 === true) {
    return result("fria-dpia-cross-reference", "not_applicable", "L'art. 27(1) esclude i sistemi destinati all'area dell'Allegato III, punto 2.", {
      basis: { role, scenario, annex3Point2: true }, asOf,
    });
  }
  if (point2 === null) {
    return result("fria-dpia-cross-reference", "needs_information", "Verificare l'esclusione dell'Allegato III, punto 2, prima di valutare la FRIA.", {
      missingFacts: ["annex3Point2"], basis: { role, scenario }, asOf,
    });
  }

  const publicService = bool(facts.publicAuthorityOrPublicService);
  const point5 = bool(facts.annex3Point5bOr5c);
  if (publicService === true || point5 === true) {
    return result("fria-dpia-cross-reference", "review_required", "Le dichiarazioni possono ricadere nell'art. 27(1): ente pubblico o soggetto privato che fornisce servizi pubblici, oppure caso dell'Allegato III, punto 5(b) o 5(c). Verificare prima del primo impiego e valutare il coordinamento con la DPIA.", {
      basis: { role, scenario, annex3Point2: false, publicAuthorityOrPublicService: publicService, annex3Point5bOr5c: point5 }, asOf, review: true,
    });
  }
  const missing = [];
  if (publicService === null) missing.push("publicAuthorityOrPublicService");
  if (point5 === null) missing.push("annex3Point5bOr5c");
  if (missing.length) {
    return result("fria-dpia-cross-reference", "needs_information", "Per l'art. 27 occorre distinguere i deployer pubblici o che forniscono servizi pubblici dai casi specifici dell'Allegato III, punto 5(b) e (c), ed escludere il punto 2.", {
      missingFacts: missing, basis: { role, scenario, annex3Point2: false }, asOf,
    });
  }
  return result("fria-dpia-cross-reference", "not_applicable", "Le condizioni soggettive e i casi specifici dell'art. 27(1) risultano non presenti sulla base delle informazioni dichiarate.", {
    basis: { role, scenario, annex3Point2: false, publicAuthorityOrPublicService: false, annex3Point5bOr5c: false }, asOf,
  });
}
export function evaluateNormativeRules({
  role = "unknown",
  scenario = "unknown",
  facts = {},
  asOf = new Date().toISOString().slice(0, 10),
} = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf) || Number.isNaN(Date.parse(asOf))) {
    throw new TypeError("La data di valutazione deve essere nel formato YYYY-MM-DD.");
  }
  if (!isRecord(facts)) throw new TypeError("I fatti dichiarati devono essere un oggetto.");
  const normalizedRole = ["provider", "deployer", "both"].includes(role) ? role : "unknown";
  const normalizedScenario = ["annex1", "annex3", "other"].includes(scenario) ? scenario : "unknown";
  const evaluations = [
    evaluateLiteracy(normalizedRole, asOf),
    evaluateAnnex("high-risk-annex-iii", normalizedScenario, "annex3", asOf),
    evaluateAnnex("high-risk-annex-i", normalizedScenario, "annex1", asOf),
    evaluateProhibited(normalizedRole, facts, asOf),
    evaluateBias(normalizedRole, normalizedScenario, facts, asOf),
    evaluateSafetyComponent(role, normalizedScenario, facts, asOf),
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
    engineVersion: NORMATIVE_ENGINE_VERSION,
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
