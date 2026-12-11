import test from "node:test";
import assert from "node:assert/strict";
import { journeyNavigationState, resolveJourneyAccess } from "./journey-access.js";

const organization = { id: "org-1" };
const steps = [
  { page: "profile", ready: true },
  { page: "systems", ready: true },
  { page: "risk", ready: false, system: "sys-1" },
  { page: "compliance", ready: false },
  { page: "tasks", ready: false },
  { page: "training", ready: false },
  { page: "docs", ready: false },
];

test("allows the current frontier and redirects later steps to the first incomplete step", () => {
  const progress = { steps };
  assert.deepEqual(resolveJourneyAccess("systems", organization, progress), { allowed: true });
  assert.deepEqual(resolveJourneyAccess("compliance", organization, progress), {
    allowed: false,
    redirect: steps[2],
  });
});

test("maps the evidence navigation alias to the final documents step", () => {
  const progress = { steps };
  assert.deepEqual(resolveJourneyAccess("evidence", organization, progress), {
    allowed: false,
    redirect: steps[2],
  });
  const complete = { steps: steps.map(step => ({ ...step, ready: true })) };
  assert.deepEqual(resolveJourneyAccess("evidence", organization, complete), { allowed: true });
});

test("keeps dashboard, settings and advisor outside the guided sequence", () => {
  for (const page of ["dashboard", "settings", "advisor", "audit"]) {
    assert.deepEqual(resolveJourneyAccess(page, organization, { steps }), { allowed: true });
  }
});

test("does not block navigation when no organization is selected", () => {
  assert.deepEqual(resolveJourneyAccess("compliance", null, { steps }), { allowed: true });
  const locked = journeyNavigationState({ steps }, null);
  assert.equal(locked("dashboard"), false);
  assert.equal(locked("settings"), false);
  assert.equal(locked("systems"), true);
});

test("navigation exposes only steps up to the first incomplete milestone", () => {
  const locked = journeyNavigationState({ steps }, organization);
  assert.equal(locked("profile"), false);
  assert.equal(locked("systems"), false);
  assert.equal(locked("risk"), false);
  assert.equal(locked("compliance"), true);
  assert.equal(locked("advisor"), false);
});
