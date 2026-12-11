import test from "node:test";
import assert from "node:assert/strict";
import { evaluateNormativeRules, NORMATIVE_ENGINE_VERSION } from "./normative-engine.js";

const get = (result, id) => result.evaluations.find(item => item.ruleId === id);

test("unknown role and missing facts remain unresolved instead of assumed", () => {
  const result = evaluateNormativeRules();
  assert.equal(get(result, "ai-literacy").status, "needs_information");
  assert.equal(get(result, "prohibited-non-consensual-material").status, "needs_information");
  assert.equal(result.nextQuestion.key, "role");
  assert.equal(result.legalConclusion, false);
  assert.equal(result.engineVersion, NORMATIVE_ENGINE_VERSION);
  assert.equal(result.engineVersion, "1.0.0");
});

test("AI literacy applies to provider and deployer roles", () => {
  for (const role of ["provider", "deployer", "both"]) {
    const result = evaluateNormativeRules({ role, scenario: "other" });
    assert.equal(get(result, "ai-literacy").status, "applicable");
    assert.equal(get(result, "ai-literacy").evidenceStatus, "declared");
  }
});

test("provider prohibited-practice screening distinguishes purpose, foreseeability and safeguards", () => {
  const risky = evaluateNormativeRules({
    role: "provider", scenario: "other",
    facts: { generatesOrManipulatesRelevantMaterial: true, intendedPurposeProhibited: false, reasonablyForeseeableReproducible: true, adequateSafeguards: false },
  });
  assert.equal(get(risky, "prohibited-non-consensual-material").status, "review_required");

  const safe = evaluateNormativeRules({
    role: "provider", scenario: "other",
    facts: { generatesOrManipulatesRelevantMaterial: true, intendedPurposeProhibited: false, reasonablyForeseeableReproducible: false },
  });
  assert.equal(get(safe, "prohibited-non-consensual-material").status, "not_applicable");

  const missing = evaluateNormativeRules({
    role: "provider", scenario: "other", facts: { generatesOrManipulatesRelevantMaterial: true },
  });
  assert.equal(get(missing, "prohibited-non-consensual-material").status, "needs_information");
  assert.equal(missing.nextQuestion.key, "intendedPurposeProhibited");
});

test("deployer prohibited-practice screening is based on actual use, not provider design facts", () => {
  const result = evaluateNormativeRules({
    role: "deployer", scenario: "other",
    facts: { generatesOrManipulatesRelevantMaterial: true, deployerUseProhibited: true },
  });
  assert.equal(get(result, "prohibited-non-consensual-material").status, "review_required");
});

test("Article 4a is conditional and fails closed when safeguards are missing", () => {
  const missing = evaluateNormativeRules({
    role: "provider", scenario: "other",
    facts: { usesSpecialCategoryDataForBias: true, biasLikelyHarm: true, strictlyNecessary: true, alternativeDataIneffective: true },
  });
  assert.equal(get(missing, "bias-detection-special-data").status, "needs_information");
  assert.equal(get(missing, "bias-detection-special-data").nextQuestion.key, "safeguardsInPlace");

  const valid = evaluateNormativeRules({
    role: "provider", scenario: "other",
    facts: { usesSpecialCategoryDataForBias: true, biasLikelyHarm: true, strictlyNecessary: true, alternativeDataIneffective: true, safeguardsInPlace: true },
  });
  assert.equal(get(valid, "bias-detection-special-data").status, "conditional");

  const invalid = evaluateNormativeRules({
    role: "provider", scenario: "other",
    facts: { usesSpecialCategoryDataForBias: true, biasLikelyHarm: true, strictlyNecessary: false, alternativeDataIneffective: true, safeguardsInPlace: true },
  });
  assert.equal(get(invalid, "bias-detection-special-data").status, "review_required");
});

test("high-risk provider Article 4a(1) requires a validated classification", () => {
  const unvalidated = evaluateNormativeRules({
    role: "provider", scenario: "annex3",
    facts: { usesSpecialCategoryDataForBias: true, strictlyNecessary: true, alternativeDataIneffective: true, safeguardsInPlace: true },
  });
  assert.equal(get(unvalidated, "bias-detection-special-data").status, "needs_information");
  assert.equal(get(unvalidated, "bias-detection-special-data").nextQuestion.key, "highRiskClassificationValidated");

  const validated = evaluateNormativeRules({
    role: "provider", scenario: "annex3",
    facts: { usesSpecialCategoryDataForBias: true, highRiskClassificationValidated: true, strictlyNecessary: true, alternativeDataIneffective: true, safeguardsInPlace: true },
  });
  assert.equal(get(validated, "bias-detection-special-data").status, "conditional");
});

test("Annex III and Annex I have distinct application dates", () => {
  const annex3 = evaluateNormativeRules({ role: "deployer", scenario: "annex3", asOf: "2026-12-11" });
  assert.equal(get(annex3, "high-risk-annex-iii").status, "not_yet_applicable");
  const annex3Later = evaluateNormativeRules({ role: "deployer", scenario: "annex3", asOf: "2027-12-02" });
  assert.equal(get(annex3Later, "high-risk-annex-iii").status, "review_required");

  const annex1 = evaluateNormativeRules({ role: "provider", scenario: "annex1", asOf: "2027-12-02" });
  assert.equal(get(annex1, "high-risk-annex-i").status, "not_yet_applicable");
  const annex1Later = evaluateNormativeRules({ role: "provider", scenario: "annex1", asOf: "2028-08-02" });
  assert.equal(get(annex1Later, "high-risk-annex-i").status, "review_required");
});

test("legacy synthetic-content deadline is provider-only and deadline passage is not a breach conclusion", () => {
  const result = evaluateNormativeRules({
    role: "provider", scenario: "other", asOf: "2026-12-11",
    facts: { generatesSyntheticContent: true, placedOnMarketBefore2026_08_02: true },
  });
  assert.equal(get(result, "legacy-synthetic-marking").status, "deadline_passed");
  assert.equal(get(result, "legacy-synthetic-marking").legalConclusion, false);

  const deployer = evaluateNormativeRules({
    role: "deployer", scenario: "other",
    facts: { generatesSyntheticContent: true, placedOnMarketBefore2026_08_02: true },
  });
  assert.equal(get(deployer, "legacy-synthetic-marking").status, "not_applicable");
});

test("FRIA requires public-service status and a high-risk scenario", () => {
  const missing = evaluateNormativeRules({ role: "deployer", scenario: "annex3" });
  assert.equal(get(missing, "fria-dpia-cross-reference").status, "needs_information");
  assert.deepEqual(get(missing, "fria-dpia-cross-reference").missingFacts, ["annex3Point2"]);

  const applicable = evaluateNormativeRules({
    role: "deployer", scenario: "annex3",
    facts: { annex3Point2: false, publicAuthorityOrPublicService: true },
    asOf: "2027-12-02",
  });
  assert.equal(get(applicable, "fria-dpia-cross-reference").status, "review_required");
});

test("FRIA applies only to the scoped Annex III cases and excludes point 2 and Annex I", () => {
  const criticalInfrastructure = evaluateNormativeRules({
    role: "deployer", scenario: "annex3",
    facts: { annex3Point2: true, publicAuthorityOrPublicService: true },
    asOf: "2027-12-02",
  });
  assert.equal(get(criticalInfrastructure, "fria-dpia-cross-reference").status, "not_applicable");

  const creditworthiness = evaluateNormativeRules({
    role: "deployer", scenario: "annex3",
    facts: { annex3Point2: false, publicAuthorityOrPublicService: false, annex3Point5bOr5c: true },
    asOf: "2027-12-02",
  });
  assert.equal(get(creditworthiness, "fria-dpia-cross-reference").status, "review_required");

  const annex1 = evaluateNormativeRules({
    role: "deployer", scenario: "annex1",
    facts: { publicAuthorityOrPublicService: true },
    asOf: "2028-08-02",
  });
  assert.equal(get(annex1, "fria-dpia-cross-reference").status, "not_applicable");
});

test("non-high-risk providers need the Article 4a(2) harm threshold", () => {
  const missing = evaluateNormativeRules({
    role: "provider", scenario: "other",
    facts: { usesSpecialCategoryDataForBias: true, strictlyNecessary: true, alternativeDataIneffective: true, safeguardsInPlace: true },
  });
  assert.equal(get(missing, "bias-detection-special-data").status, "needs_information");
  assert.equal(get(missing, "bias-detection-special-data").nextQuestion.key, "biasLikelyHarm");

  const denied = evaluateNormativeRules({
    role: "provider", scenario: "other",
    facts: { usesSpecialCategoryDataForBias: true, biasLikelyHarm: false, strictlyNecessary: true, alternativeDataIneffective: true, safeguardsInPlace: true },
  });
  assert.equal(get(denied, "bias-detection-special-data").status, "review_required");
});

test("SME documentation is conditional on provider, high-risk use and company size", () => {
  const eligible = evaluateNormativeRules({
    role: "provider", scenario: "annex3",
    facts: { companySize: "sme", officialSimplifiedFormAvailable: null },
  });
  assert.equal(get(eligible, "high-risk-simplified-documentation").status, "conditional");
  assert.deepEqual(get(eligible, "high-risk-simplified-documentation").missingFacts, ["officialSimplifiedFormAvailable"]);

  const deployer = evaluateNormativeRules({
    role: "deployer", scenario: "annex3", facts: { companySize: "sme" },
  });
  assert.equal(get(deployer, "high-risk-simplified-documentation").status, "not_applicable");
});

test("facts are not silently inferred or accepted with invalid shapes", () => {
  assert.throws(() => evaluateNormativeRules({ role: "provider", facts: [] }), TypeError);
  assert.throws(() => evaluateNormativeRules({ role: "provider", asOf: "11/12/2026" }), TypeError);
  const result = evaluateNormativeRules({ role: "provider", scenario: "other" });
  assert.equal(get(result, "bias-detection-special-data").factBasis.usesSpecialCategoryDataForBias, undefined);
  assert.equal(get(result, "bias-detection-special-data").legalConclusion, false);
});


test("default assessment date uses the current UTC date, not the registry review date", () => {
  const today = new Date().toISOString().slice(0, 10);
  const result = evaluateNormativeRules({ role: "provider", scenario: "other" });
  assert.equal(result.evaluatedAt, today);
  assert.ok(result.evaluations.every(item => item.evaluatedAt === today));
});
