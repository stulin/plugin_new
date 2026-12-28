export const TEST_HOOKS_ENABLED = true;

export function forcedTestTabId(): number | null {
  const forced = new URLSearchParams(window.location.search).get("tab");
  if (forced && Number.isFinite(Number(forced))) return Number(forced);
  return null;
}
