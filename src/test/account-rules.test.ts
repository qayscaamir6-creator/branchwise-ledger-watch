import { describe, expect, it } from "vitest";
import { canDeleteAccount, validateBranchName, validateNewPassword } from "@/lib/account-rules";

describe("Admin account management rules", () => {
  it("allows deleting an employee but not the current admin", () => {
    expect(canDeleteAccount({ actorUserId: "owner", targetUserId: "employee", targetRoles: ["branch"] }).allowed).toBe(true);
    expect(canDeleteAccount({ actorUserId: "owner", targetUserId: "owner", targetRoles: [] }).allowed).toBe(false);
  });
  it("never allows deleting another admin", () => {
    expect(canDeleteAccount({ actorUserId: "owner", targetUserId: "other", targetRoles: ["branch", "admin"] }).allowed).toBe(false);
  });
  it("accepts passwords between 6 and 72 characters without trimming", () => {
    expect(validateNewPassword("12345").ok).toBe(false);
    expect(validateNewPassword("123456").ok).toBe(true);
    expect(validateNewPassword("a".repeat(72)).ok).toBe(true);
    expect(validateNewPassword("a".repeat(73)).ok).toBe(false);
  });
  it("accepts renamed shops and trims surrounding spaces", () => {
    expect(validateBranchName("  Meherad Cusub  ")).toEqual({ ok: true, value: "Meherad Cusub" });
    expect(validateBranchName(" ").ok).toBe(false);
    expect(validateBranchName("a".repeat(61)).ok).toBe(false);
  });
});