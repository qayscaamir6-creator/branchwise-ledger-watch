import { describe, expect, it } from "vitest";
import {
  adminLabelForRoles,
  canEditAccount,
  validateCoAdminUsername,
  canDeleteAccount,
  displayLogin,
  loginEmailFor,
  normalizeLoginUsername,
  usernameFromBranchName,
  validateBranchName,
  validateBranchUsername,
  validateNewPassword,
} from "@/lib/account-rules";

describe("Admin account management rules", () => {
  it("allows deleting an employee but not the current admin", () => {
    expect(canDeleteAccount({ actorUserId: "owner", targetUserId: "employee", targetRoles: ["branch"] }).allowed).toBe(true);
    expect(canDeleteAccount({ actorUserId: "owner", targetUserId: "owner", targetRoles: [] }).allowed).toBe(false);
  });
  it("never allows deleting another admin", () => {
    expect(canDeleteAccount({ actorUserId: "owner", targetUserId: "other", targetRoles: ["branch", "admin"] }).allowed).toBe(false);
  });
  it("tags admins as Admin Guud or Maamulaha Shaqada", () => {
    expect(adminLabelForRoles(["admin", "main_admin"])).toBe("Admin Guud");
    expect(adminLabelForRoles(["admin"])).toBe("Maamulaha Shaqada");
    expect(adminLabelForRoles(["branch"])).toBeNull();
  });
  it("protects the Main Admin from the Second Admin", () => {
    const main = ["admin", "main_admin"];
    expect(canDeleteAccount({ actorUserId: "co", targetUserId: "owner", targetRoles: main }).allowed).toBe(false);
    expect(canEditAccount({ actorUserId: "co", targetUserId: "owner", targetRoles: main }).allowed).toBe(false);
    expect(canEditAccount({ actorUserId: "owner", targetUserId: "owner", targetRoles: main, actorIsMainAdmin: true }).allowed).toBe(true);
    expect(canDeleteAccount({ actorUserId: "owner", targetUserId: "co", targetRoles: ["admin"], actorIsMainAdmin: true }).allowed).toBe(true);
    expect(canEditAccount({ actorUserId: "co", targetUserId: "employee", targetRoles: ["branch"] }).allowed).toBe(true);
    expect(canEditAccount({ actorUserId: "co", targetUserId: "co2", targetRoles: ["admin"] }).allowed).toBe(false);
  });
  it("a Second Admin username cannot be 'admin' or a branch's username", () => {
    expect(validateCoAdminUsername("Admin 2", ["Buundo"])).toEqual({ ok: true, username: "admin2" });
    expect(validateCoAdminUsername("ADMIN", []).ok).toBe(false);
    expect(validateCoAdminUsername("buundo", ["Buundo"]).ok).toBe(false);
    expect(validateCoAdminUsername("a", []).ok).toBe(false);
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
  it("a branch's login username is its name, lowercased with spaces removed", () => {
    expect(usernameFromBranchName("Suldaan")).toBe("suldaan");
    expect(usernameFromBranchName("Buundo")).toBe("buundo");
    expect(usernameFromBranchName("888Star")).toBe("888star");
    expect(usernameFromBranchName("Suld DBBet")).toBe("sulddbbet");
  });
  it("login is case-insensitive and uses @suldaan.local behind the scenes", () => {
    expect(normalizeLoginUsername("Buundo")).toBe(normalizeLoginUsername(" buundo "));
    expect(normalizeLoginUsername("Suld DBBet")).toBe("sulddbbet");
    expect(loginEmailFor("Buundo")).toBe("buundo@suldaan.local");
    expect(loginEmailFor("ADMIN")).toBe("admin@suldaan.local");
    expect(displayLogin("buundo@suldaan.local")).toBe("buundo");
    expect(displayLogin("someone@gmail.com")).toBe("someone@gmail.com");
  });
  it("a branch name cannot take the Admin's username or another branch's username", () => {
    expect(validateBranchUsername("Admin", []).ok).toBe(false);
    expect(validateBranchUsername("Win Win", ["WinWin"]).ok).toBe(false);
    expect(validateBranchUsername("MelBet", ["WinWin", "Buundo"])).toEqual({ ok: true, username: "melbet" });
  });
});
