import test from "node:test";
import assert from "node:assert/strict";
import {
  NORMATIVE_REGISTRY_VERSION,
  NORMATIVE_REGISTRY_REVIEWED_AT,
  NORMATIVE_SOURCES,
  NORMATIVE_SOURCE_BY_ID,
  NORMATIVE_RULES,
  getNormativeRule,
  getNormativeRules,
  getRuleTemporalStatus,
} from "./normative-registry.js";

test("registry has a dated version and official primary sources", () => {
  assert.equal(NORMATIVE_REGISTRY_VERSION, "2026-12-11.1");
  assert.equal(NORMATIVE_REGISTRY_REVIEWED_AT, "2026-12-11");
  assert.ok(NORMATIVE_SOURCES.length >= 8);
  assert.ok(NORMATIVE_SOURCES.every(source => source.id && source.title && source.url && source.official === true));
  assert.equal(NORMATIVE_SOURCE_BY_ID["ai-omnibus-2026-1744"].enteredIntoForce, "2026-07-27");
  assert.equal(NORMATIVE_SOURCE_BY_ID["ai-act-consolidated-2026-07-27"].legalStatus, "reference_only");
});

test("draft guidance is not classified as binding law", () => {
  const draft = NORMATIVE_SOURCE_BY_ID["ec-high-risk-guidelines-draft"];
  assert.equal(draft.legalStatus, "draft_non_binding");
  assert.equal(draft.state, "draft");
  assert.equal(getNormativeRule("high-risk-annex-iii").legalStatus, "binding");
});

test("AI literacy reflects amended Article 4 and its role scope", () => {
  const rule = getNormativeRule("ai-literacy");
  assert.equal(rule.appliesFrom, "2026-07-27");
  assert.deepEqual(rule.subjectRoles, ["provider", "deployer"]);
  assert.match(rule.caveat, /specifico livello individuale/);
});

test("new Article 5 prohibitions apply from 2 December 2026", () => {
  const rule = getNormativeRule("prohibited-non-consensual-material");
  assert.equal(rule.appliesFrom, "2026-12-02");
  assert.ok(rule.provisions.includes("Art. 5(1a)"));
  assert.match(rule.caveat, /provider/);
  assert.match(rule.caveat, /deployer/);
});

test("legacy synthetic marking transition is distinct and deadline is recorded", () => {
  const rule = getNormativeRule("legacy-synthetic-marking");
  assert.equal(rule.appliesFrom, "2026-08-02");
  assert.equal(rule.deadline, "2026-12-02");
  assert.equal(getRuleTemporalStatus(rule, "2026-12-11"), "deadline_passed");
  assert.equal(getRuleTemporalStatus(rule, "2026-12-01"), "applicable");
});

test("high-risk timelines remain separate for Annex III and Annex I", () => {
  assert.equal(getNormativeRule("high-risk-annex-iii").appliesFrom, "2027-12-02");
  assert.equal(getNormativeRule("high-risk-annex-i").appliesFrom, "2028-08-02");
  assert.equal(getRuleTemporalStatus(getNormativeRule("high-risk-annex-iii"), "2026-12-11"), "not_yet_applicable");
});

test("role filter does not assign deployer-only rules to providers", () => {
  const deployerRules = getNormativeRules({ role: "deployer" });
  assert.ok(deployerRules.some(rule => rule.id === "fria-dpia-cross-reference"));
  assert.ok(!deployerRules.some(rule => rule.id === "high-risk-safety-component-definition"));
});

test("all rule source identifiers resolve to official source records", () => {
  for (const rule of NORMATIVE_RULES) {
    for (const sourceId of rule.sourceIds) {
      assert.ok(NORMATIVE_SOURCE_BY_ID[sourceId], rule.id + " references missing source " + sourceId);
    }
  }
});

test("transition deadline is not marked passed before its date", () => {
  const rule = getNormativeRule("legacy-synthetic-marking");
  assert.equal(getRuleTemporalStatus(rule, "2026-12-01"), "applicable");
  assert.equal(getRuleTemporalStatus(rule, "2026-12-03"), "deadline_passed");
});

test("future high-risk obligations become applicable on their effective date", () => {
  const rule = getNormativeRule("high-risk-annex-i");
  assert.equal(getRuleTemporalStatus(rule, "2028-08-01"), "not_yet_applicable");
  assert.equal(getRuleTemporalStatus(rule, "2028-08-02"), "applicable");
});

test("FRIA rule is limited to Annex III and has a future application date", () => {
  const rule = getNormativeRule("fria-dpia-cross-reference");
  assert.equal(rule.appliesFrom, "2027-12-02");
  assert.match(rule.applicability, /punti 5\(b\) e 5\(c\)/);
});

test("conditional rules are not presented as universally applicable", () => {
  assert.equal(getRuleTemporalStatus(getNormativeRule("fria-dpia-cross-reference"), "2026-12-11"), "not_yet_applicable");
  assert.equal(getRuleTemporalStatus(getNormativeRule("fria-dpia-cross-reference"), "2027-12-02"), "conditional");
  assert.equal(getRuleTemporalStatus(getNormativeRule("high-risk-simplified-documentation"), "2026-12-11"), "conditional");
  assert.ok(getNormativeRules({ role: "unknown" }).length >= NORMATIVE_RULES.length);
});

test("unknown rule identifiers are not silently fabricated", () => {
  assert.equal(getNormativeRule("not-a-real-rule"), null);
});
