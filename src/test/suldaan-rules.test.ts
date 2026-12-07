import { describe, expect, it } from "vitest";
import { balanceStatus, checkTargetAmount, computeTotals, formatMoney, isValidWhatsAppDigits, normalizeE164Digits } from "@/lib/format";
import {
  ACCOUNTING_CATEGORIES,
  emptyCategoryAmounts,
  parseCategoryAmounts,
  sumCategoryAmounts,
} from "@/lib/categories";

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

  it("lists the seven accounting categories in the owner's order", () => {
    expect(ACCOUNTING_CATEGORIES.map((c) => c.label)).toEqual([
      "Suldaan",
      "Buundo",
      "888Star",
      "BetWinner",
      "WinWin",
      "MelBet",
      "Suld DBBet",
    ]);
  });

  it("sums only the seven named categories and ignores unknown keys", () => {
    const total = sumCategoryAmounts({
      suldaan: 400,
      buundo: 250,
      "888star": 100.5,
      betwinner: 0,
      winwin: 49.5,
      melbet: 0,
      suld_dbbet: 0,
      other_brand: 9999,
    });
    expect(total).toBeCloseTo(800, 2);
  });

  it("blocks the entry when the seven-category total is below the branch target", () => {
    const total = sumCategoryAmounts({ suldaan: 300, buundo: 100, "888star": 50 });
    expect(checkTargetAmount(total, 500)).toEqual({ ok: false, shortfall: 50, targetAmount: 500 });
  });

  it("allows the entry when the seven-category total reaches the target", () => {
    const total = sumCategoryAmounts({ suldaan: 300, buundo: 100, "888star": 50, winwin: 50 });
    expect(checkTargetAmount(total, 500)).toEqual({ ok: true, shortfall: 0, targetAmount: 500 });
  });

  it("reads a stored entry back into all seven fields", () => {
    const parsed = parseCategoryAmounts({ suldaan: "400", buundo: 250, junk: "x", melbet: -9 });
    expect(parsed.suldaan).toBe(400);
    expect(parsed.buundo).toBe(250);
    expect(parsed.melbet).toBe(0);
    expect(Object.keys(parsed)).toHaveLength(7);
  });

  it("starts every branch form with seven empty fields", () => {
    expect(emptyCategoryAmounts()).toEqual({
      suldaan: 0,
      buundo: 0,
      "888star": 0,
      betwinner: 0,
      winwin: 0,
      melbet: 0,
      suld_dbbet: 0,
    });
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
