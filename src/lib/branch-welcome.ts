/** Session IDs survive token refreshes, but change on each new sign-in. Not an auth check. */
export function loginSessionId(accessToken: string): string | null {
  try {
    const payload = accessToken.split(".")[1];
    if (!payload) return null;
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const claims: unknown = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")));
    if (typeof claims !== "object" || claims === null || !("session_id" in claims)) return null;
    return typeof claims.session_id === "string" && claims.session_id.length > 0 ? claims.session_id : null;
  } catch {
    return null;
  }
}

export function welcomeDismissalKey(sessionId: string): string {
  return `suldaan:branch-welcome:${sessionId}`;
}

export function shouldShowBranchWelcome(sessionId: string | null, dismissed: string | null): boolean {
  return Boolean(sessionId) && dismissed !== "dismissed";
}