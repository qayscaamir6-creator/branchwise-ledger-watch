import { describe, expect, it } from "vitest";
import { shopNameFromSection } from "@/lib/features";
import { validateBranchUsername } from "@/lib/account-rules";

describe("turning a custom section into a Meherad", () => {
  it("drops the emoji so the name works as a login username", () => {
    expect(shopNameFromSection("SULDAAN INTERNET 🛜")).toBe("SULDAAN INTERNET");
  });
  it("still refuses a name another Meherad already uses", () => {
    const name = shopNameFromSection("  Suldaan 🏪 ");
    expect(name).toBe("Suldaan");
    expect(validateBranchUsername(name, ["Suldaan", "Buundo"]).ok).toBe(false);
    expect(validateBranchUsername(shopNameFromSection("SULDAAN INTERNET 🛜"), ["Suldaan", "Buundo"])).toEqual({ ok: true, username: "suldaaninternet" });
  });
});
