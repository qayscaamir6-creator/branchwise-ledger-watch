import { describe, expect, it } from "vitest";
import { computeTotals, formatMoney, isValidWhatsAppDigits, normalizeE164Digits } from "@/lib/format";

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
});