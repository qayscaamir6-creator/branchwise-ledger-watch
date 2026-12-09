import { describe, expect, it } from "vitest";
import { buildDailyReport, canWriteClosing, canWriteDeduction, capitalSplit, currentBusinessDate, groupLedgerByDay, closingDifference, effectiveBalance, formatDifference, hasSubmittedAmount, latestClosings, profitSummary, reconciliationAmounts, sheetDeficits, shiftBusinessDate, sheetTotals, TOTAL_ROW_NAME, type SheetRow } from "@/lib/reconciliation";

const targets: [string, number][] = [["Suldaan", 1000], ["Buundo", 200], ["888Star", 500], ["BetWinner", 600], ["WinWin", 200], ["MelBet", 200], ["Suld DBBet", 110]];
const sheet = (closings: Record<string, number | null> = {}): SheetRow[] =>
  targets.map(([name, target]) => ({ branchId: name, name, target, closing: name in closings ? (closings[name] ?? null) : target }));

describe("Shaxda Xisaabta Maalinlaha ah", () => {
  it("subtracts a $40 deduction from $1,100 submitted, leaving $1,060 and $60 profit against $1,000", () => {
    expect(reconciliationAmounts(1100, 40, 1000)).toEqual({ closing: 1060, difference: 60 });
  });

  it("reports a loss when deductions leave the account below its target", () => {
    expect(reconciliationAmounts(1100, 140, 1000)).toEqual({ closing: 960, difference: -40 });
  });

  it("keeps submitted, deducted and remaining totals separate", () => {
    const rows: SheetRow[] = [{ branchId: "s", name: "Suldaan", target: 1000, submitted: 1100, deducted: 40, closing: 1060 }];
    expect(sheetTotals(rows)).toMatchObject({ submittedTotal: 1100, deductedTotal: 40, closingTotal: 1060, net: 60 });
    expect(profitSummary(rows, 0).totalProfit).toBe(60);
  });

  it("the seven targets add up to $2,810", () => {
    expect(sheetTotals(sheet()).targetTotal).toBe(2810);
  });

  it("shows the difference as +$6, $0 or -$1 (Wuu dhiman yahay)", () => {
    expect(formatDifference(closingDifference(1006, 1000))).toBe("+$6");
    expect(formatDifference(closingDifference(200, 200))).toBe("$0");
    expect(formatDifference(closingDifference(199, 200))).toBe("-$1 (Wuu dhiman yahay)");
  });

  it("does not raise the alarm for a zero submission that has not been sent", () => {
    const rows: SheetRow[] = [{ branchId: "s", name: "Suldaan", target: 1000, submitted: 0, deducted: 0, closing: 0 }];
    expect(hasSubmittedAmount(rows[0]!)).toBe(false);
    expect(sheetDeficits(rows)).toEqual([]);
  });

  it("rings the alarm for $950 submitted against a $1,000 target", () => {
    const rows: SheetRow[] = [{ branchId: "s", name: "Suldaan", target: 1000, submitted: 950, deducted: 0, closing: 950 }];
    expect(hasSubmittedAmount(rows[0]!)).toBe(true);
    expect(sheetDeficits(rows)).toEqual([{ name: "Suldaan", missing: 50 }, { name: "WADARTA GUUD", missing: 50 }]);
  });

  it("does not ring for unsubmitted zero rows when another branch is above target", () => {
    const rows: SheetRow[] = [
      { branchId: "s", name: "Suldaan", target: 1000, submitted: 1100, deducted: 40, closing: 1060 },
      { branchId: "b", name: "Buundo", target: 200, submitted: 0, deducted: 0, closing: 0 },
    ];
    expect(sheetDeficits(rows)).toEqual([]);
  });

  it("starts a new accounting day at Mogadishu midnight", () => {
    expect(currentBusinessDate(new Date("2026-12-09T20:59:00Z"))).toBe("2026-12-09");
    expect(currentBusinessDate(new Date("2026-12-09T21:00:00Z"))).toBe("2026-12-10");
    expect(currentBusinessDate(new Date("2026-12-09T21:54:00Z"))).toBe("2026-12-10");
  });

  it("steps back to yesterday across month and year boundaries", () => {
    expect(shiftBusinessDate("2026-12-10", -1)).toBe("2026-12-09");
    expect(shiftBusinessDate("2026-12-01", -1)).toBe("2026-11-30");
    expect(shiftBusinessDate("2027-01-01", -1)).toBe("2026-12-31");
    expect(shiftBusinessDate("2026-12-09", 1)).toBe("2026-12-10");
  });

  it("raises the alarm when one row is short, listing the exact missing amount", () => {
    expect(sheetDeficits(sheet())).toEqual([]);
    expect(sheetDeficits(sheet({ WinWin: 199, Suldaan: 1006 }))).toEqual([{ name: "WinWin", missing: 1 }]);
  });

  it("raises the alarm when WADARTA GUUD is below $2,810", () => {
    const deficits = sheetDeficits(sheet({ WinWin: 150, Suldaan: 1006 }));
    expect(deficits).toEqual([{ name: "WinWin", missing: 50 }, { name: "WADARTA GUUD", missing: 44 }]);
    // Unfilled rows do not create a total alarm before those branches submit.
    expect(sheetDeficits(sheet({ WinWin: null }))).toEqual([]);
    expect(sheetTotals(sheet({ WinWin: null })).net).toBe(-200);
  });

  it("total profit counts only rows above target, and commission comes off it", () => {
    const rows = sheet({ Suldaan: 1006, Buundo: 230, WinWin: 199 });
    expect(sheetTotals(rows).net).toBe(35);
    expect(profitSummary(rows, 10)).toEqual({ totalProfit: 36, commission: 10, netProfit: 26 });
  });

  it("ignores a newer zero closing because it is not a submission", () => {
    const latest = latestClosings([
      { branch_id: "a", closing_date: "2026-12-09", closing_balance: 950, submitted_amount: 950 },
      { branch_id: "a", closing_date: "2026-12-10", closing_balance: 0, submitted_amount: 0 },
    ]);
    expect(effectiveBalance(latest.get("a"), 900)).toBe(950);
  });

  it("a branch's balance is its newest closing, else the old ledger total", () => {
    const latest = latestClosings([
      { branch_id: "a", closing_date: "2026-12-08", closing_balance: 150 },
      { branch_id: "a", closing_date: "2026-12-09", closing_balance: 199 },
    ]);
    expect(effectiveBalance(latest.get("a"), 900)).toBe(199);
    expect(effectiveBalance(latest.get("b"), 900)).toBe(900);
  });

  it("the copied report lists every account, the totals and the missing amounts", () => {
    const text = buildDailyReport({ date: "2026-12-09", rows: sheet({ WinWin: 199 }), commission: 0, notes: "Salaan" });
    expect(text).toContain("Taariikhda: 09/12/2026");
    expect(text).toContain("WinWin: $199 (Laga rabo $200) → -$1 (Wuu dhiman yahay)");
    expect(text).toContain("WADARTA GUUD*: $2,809 (Laga rabo $2,810)");
    expect(text).toContain("Faahfaahin: Salaan");
  });
  it("a branch's own report leaves out company totals and profit", () => {
    const own: SheetRow[] = [{ branchId: "w", name: "WinWin", target: 200, submitted: 199, deducted: 0, closing: 199 }];
    const text = buildDailyReport({ date: "2026-12-09", rows: own, commission: 0, notes: "", companyTotals: false });
    expect(text).toContain("WinWin");
    expect(text).not.toContain(TOTAL_ROW_NAME);
    expect(text).not.toContain("TOTAL PROFIT");
    expect(text).toContain("- WinWin: $1");
  });

});

 describe("closing write access", () => {
  it("only the General Admin may edit deductions", () => {
    expect(canWriteDeduction(true)).toBe(true);
    expect(canWriteDeduction(false)).toBe(false);
  });
  it("a branch can submit its own daily amount only before the row is saved", () => {
    expect(canWriteClosing(false, "WinWin", "WinWin", false)).toBe(true);
    expect(canWriteClosing(false, "WinWin", "WinWin", true)).toBe(false);
    expect(canWriteClosing(false, "WinWin", "Suldaan", false)).toBe(false);
  });
  it("only General Admin can correct submitted rows; the Operations Manager cannot", () => {
    expect(canWriteClosing(true, null, "Suldaan", true)).toBe(true);
    expect(canWriteClosing(false, null, "Suldaan", true)).toBe(false);
    expect(canWriteClosing(false, null, "Suldaan", false)).toBe(false);
  });
});

describe("Wadarta Maalin Kasta Hoosteeda", () => {
  it("takes the surplus above the base capital as profit: $1,150 on $1,000 leaves $150 profit and $1,000 capital", () => {
    expect(capitalSplit(1150, 1000)).toEqual({ incomeTotal: 1150, profit: 150, remaining: 1000 });
  });

  it("takes no profit at or below the base capital", () => {
    expect(capitalSplit(1000, 1000)).toEqual({ incomeTotal: 1000, profit: 0, remaining: 1000 });
    expect(capitalSplit(940, 1000)).toEqual({ incomeTotal: 940, profit: 0, remaining: 940 });
  });

  it("gives every day its own footer, newest day first, with profit counted per branch", () => {
    const branches = [{ id: "suldaan", target_amount: 1000 }, { id: "winwin", target_amount: 200 }];
    const closing = (branch_id: string, closing_date: string, closing_balance: number, target_amount: number) =>
      ({ id: `${branch_id}-${closing_date}`, branch_id, closing_date, closing_balance, target_amount, notes: "", shift: "day" });
    const days = groupLedgerByDay({
      branches,
      closings: [closing("winwin", "2026-12-09", 190, 200), closing("suldaan", "2026-12-09", 1150, 1000), closing("suldaan", "2026-12-08", 1000, 1000)],
      entries: [{ id: "old", branch_id: "winwin", entry_date: "2026-12-07", income: 260, expense: 10 }],
    });
    expect(days.map((day) => day.date)).toEqual(["2026-12-09", "2026-12-08", "2026-12-07"]);
    expect(days[0]?.branches.map((b) => b.branchId)).toEqual(["suldaan", "winwin"]);
    // WinWin's $10 shortfall does not cancel Suldaan's $150 profit.
    expect(days[0]?.summary).toEqual({ incomeTotal: 1340, profit: 150, remaining: 1190 });
    expect(days[1]?.summary).toEqual({ incomeTotal: 1000, profit: 0, remaining: 1000 });
    // A day from before the closings uses its ledger entries against the current target.
    expect(days[2]?.summary).toEqual({ incomeTotal: 250, profit: 50, remaining: 200 });
  });
});
