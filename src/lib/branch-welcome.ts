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

export const WELCOME_MESSAGE_MAX = 500;
/** Shown until Admin Guud saves a message of their own. */
export const DEFAULT_WELCOME_MESSAGE = "Waxaad ku soo biirtay nidaamka casriga ah ee SULDAAN ONLINE BUSINESS. Shaqo wacan!";

/** Trimmed message ready to save ("" restores the default), or null when it is too long. */
export function normalizeWelcomeMessage(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length <= WELCOME_MESSAGE_MAX ? trimmed : null;
}

/** The text the welcome popup shows: Admin Guud's saved message, else the default. */
export function welcomeMessageText(saved: string | null | undefined): string {
  const trimmed = (saved ?? "").trim();
  return trimmed.length > 0 ? trimmed : DEFAULT_WELCOME_MESSAGE;
}
