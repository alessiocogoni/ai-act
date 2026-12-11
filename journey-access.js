// Navigation policy for the guided journey. This is UX gating, not authorization.
export const journeyPageAliases = Object.freeze({ evidence: "docs" });

export function resolveJourneyAccess(requestedPage, organization, progress) {
  if (!organization?.id || ["dashboard", "settings", "advisor", "audit"].includes(requestedPage)) {
    return { allowed: true };
  }

  const steps = Array.isArray(progress?.steps) ? progress.steps : [];
  const targetPage = journeyPageAliases[requestedPage] || requestedPage;
  const requestedIndex = steps.findIndex(step => step.page === targetPage);
  const firstIncomplete = steps.findIndex(step => !step.ready);
  const frontier = firstIncomplete < 0 ? steps.length - 1 : firstIncomplete;

  if (requestedIndex < 0) {
    return firstIncomplete < 0
      ? { allowed: true }
      : { allowed: false, redirect: steps[frontier] };
  }
  return requestedIndex <= frontier
    ? { allowed: true }
    : { allowed: false, redirect: steps[frontier] };
}

export function journeyNavigationState(progress, organization) {
  const steps = Array.isArray(progress?.steps) ? progress.steps : [];
  const firstIncomplete = steps.findIndex(step => !step.ready);
  const frontier = firstIncomplete < 0 ? steps.length - 1 : firstIncomplete;
  const byPage = new Map(steps.map((step, index) => [step.page, index]));

  return page => {
    if (!organization?.id) return !["dashboard", "settings"].includes(page);
    const name = journeyPageAliases[page] || page;
    const index = byPage.get(name);
    return index === undefined
      ? !["dashboard", "settings", "advisor", "audit"].includes(page) && firstIncomplete >= 0
      : index > frontier;
  };
}
