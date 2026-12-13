import { describe, expect, it } from "vitest";
import { DEFAULT_WELCOME_MESSAGE, loginSessionId, normalizeWelcomeMessage, shouldShowBranchWelcome, welcomeDismissalKey, welcomeMessageText } from "@/lib/branch-welcome";

const token = (session: string, expiry: number) => `header.${btoa(JSON.stringify({ session_id: session, exp: expiry }))}.signature`;

describe("Branch welcome once per login", () => {
  it("shows on a login that has not been dismissed", () => {
    expect(shouldShowBranchWelcome("branch-login-1", null)).toBe(true);
  });
  it("does not show again after dismissal in the same login", () => {
    expect(shouldShowBranchWelcome("branch-login-1", "dismissed")).toBe(false);
  });
  it("uses a new dismissal key on every new login", () => {
    const dismissed = new Map([[welcomeDismissalKey("branch-login-1"), "dismissed"]]);
    expect(shouldShowBranchWelcome("branch-login-2", dismissed.get(welcomeDismissalKey("branch-login-2")) ?? null)).toBe(true);
  });
  it("does not repeat when an access token refreshes", () => {
    expect(loginSessionId(token("branch-login-1", 100))).toBe("branch-login-1");
    expect(loginSessionId(token("branch-login-1", 200))).toBe("branch-login-1");
  });
  it("does not show without a login session", () => {
    expect(shouldShowBranchWelcome(null, null)).toBe(false);
    expect(loginSessionId("invalid")).toBeNull();
  });
});
describe("Editable welcome message", () => {
  it("shows the message Admin Guud saved", () => {
    expect(welcomeMessageText("  Subax wanaagsan, shaqo wacan!  ")).toBe("Subax wanaagsan, shaqo wacan!");
  });
  it("falls back to the standard text when nothing is saved", () => {
    expect(welcomeMessageText("")).toBe(DEFAULT_WELCOME_MESSAGE);
    expect(welcomeMessageText(undefined)).toBe(DEFAULT_WELCOME_MESSAGE);
  });
  it("rejects a message longer than 500 characters", () => {
    expect(normalizeWelcomeMessage("a".repeat(500))).toBe("a".repeat(500));
    expect(normalizeWelcomeMessage("a".repeat(501))).toBeNull();
  });
});
