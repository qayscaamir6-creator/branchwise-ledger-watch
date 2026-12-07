import { describe, expect, it } from "vitest";
import { balanceStatus, canEditEntry, checkTargetAmount, computeTotals, formatMoney, isValidWhatsAppDigits, normalizeE164Digits } from "@/lib/format";

describe("Suldaan Smart accounting & WhatsApp rules", () => {
  it("computes grand totals across 8 branches accurately", () => {
    const totals = computeTotals([
      { income: 1200.5, expense: 200.25 },
      { income: 850, expense: 150 },
      { income: 0, expense: 75.5 },
    ]);
    expect(totals.income).toBeCloseTo(2050.5, 2);
    expect(totals.expense).toBeCloseTo(425.75, 2);
    expect(totals.net).toBeCloseTo(1624.75, 2);
  });

  it("normalizes Admin WhatsApp number +252 67 2222291 to E.164 digits without plus", () => {
    const digits = normalizeE164Digits("+252 67 2222291");
    expect(digits).toBe("252672222291");
    expect(isValidWhatsAppDigits(digits)).toBe(true);
    expect(isValidWhatsAppDigits("12345")).toBe(false);
  });

  it("formats USD currency cleanly", () => {
    expect(formatMoney(1250.5, "USD")).toBe("$1,250.50");
    expect(formatMoney(-40, "USD")).toBe("-$40.00");
  });

  it("blocks submission and reports exact shortfall when below branch target amount", () => {
    expect(checkTargetAmount(350, 500)).toEqual({ ok: false, shortfall: 150, targetAmount: 500 });
  });

  it("allows submission when it equals the branch target", () => {
    expect(checkTargetAmount(500, 500)).toEqual({ ok: true, shortfall: 0, targetAmount: 500 });
  });

  it("allows submission when it exceeds the branch target", () => {
    expect(checkTargetAmount(625.5, 500)).toEqual({ ok: true, shortfall: 0, targetAmount: 500 });
  });

  it("does not impose a minimum before Admin sets a target", () => {
    expect(checkTargetAmount(0, 0)).toEqual({ ok: true, shortfall: 0, targetAmount: 0 });
  });

  it("blocks a branch entry whose single income amount is below the branch target", () => {
    expect(checkTargetAmount(450, 500)).toEqual({ ok: false, shortfall: 50, targetAmount: 500 });
  });

  it("lets a branch edit only its own branch's transactions", () => {
    expect(canEditEntry({ isAdmin: false, userBranchId: "buundo", entryBranchId: "buundo" })).toBe(true);
    expect(canEditEntry({ isAdmin: false, userBranchId: "buundo", entryBranchId: "suldaan" })).toBe(false);
    expect(canEditEntry({ isAdmin: false, userBranchId: null, entryBranchId: "suldaan" })).toBe(false);
    expect(canEditEntry({ isAdmin: true, userBranchId: null, entryBranchId: "suldaan" })).toBe(true);
  });

  it("flags a branch balance as below, at or above its target minimum balance", () => {
    expect(balanceStatus(999.99, 1000)).toBe("below");
    expect(balanceStatus(1000, 1000)).toBe("at");
    expect(balanceStatus(1000.01, 1000)).toBe("above");
    expect(balanceStatus(0, 110)).toBe("below");
    expect(balanceStatus(-50, 200)).toBe("below");
    expect(balanceStatus(500, 0)).toBe("none");
  });
});
