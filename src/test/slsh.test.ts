import { describe, expect, it } from "vitest";
import { applyWithdrawal, canEditWithdrawalAccount, canSaveSlshWithdrawal, ownBranchWithdrawalRows, normalizeWithdrawalAccountNumber, formatSlsh, matchBranch, parseSlshAmount, validateWithdrawalRows, withdrawalTotal, type WithdrawalRow } from "@/lib/slsh";

const branches = ["Suldaan", "Buundo", "888Star", "BetWinner", "WinWin", "MelBet", "Suld DBBet"].map((name) => ({ id: name, name }));

describe("SLSH withdrawal ledger", () => {
  it("allows only the General Admin to change the central destination", () => {
    expect(canEditWithdrawalAccount(true, true)).toBe(true);
    expect(canEditWithdrawalAccount(true, false)).toBe(false);
    expect(canEditWithdrawalAccount(false, true)).toBe(false);
    expect(canEditWithdrawalAccount(false, false)).toBe(false);
  });
  it("accepts the owner's new international number and future valid numbers", () => {
    expect(normalizeWithdrawalAccountNumber(" +252672019612 ")).toBe("+252672019612");
    expect(normalizeWithdrawalAccountNumber("+252672222291")).toBe("+252672222291");
  });

  it("rejects invalid central numbers instead of using a hard-coded fallback", () => {
    for (const number of ["", "672019612", "+0252672019612", "+252abc", "+12", "+1234567890123456"]) {
      expect(normalizeWithdrawalAccountNumber(number)).toBeNull();
    }
  });
  it("reads amounts exactly as written, with no conversion", () => {
    expect(parseSlshAmount("1,833")).toBe(1833);
    expect(parseSlshAmount("57")).toBe(57);
    expect(formatSlsh(1833)).toBe("SLSH 1,833");
  });

  it("rejects zero, negative and unreadable amounts", () => {
    expect(parseSlshAmount("0")).toBeNull();
    expect(parseSlshAmount("-5")).toBeNull();
    expect(parseSlshAmount("abc")).toBeNull();
  });

  it("matches screenshot names to branches and leaves unknown names for the Admin", () => {
    expect(matchBranch("SULDAAN ONLINE EXCHANGE", branches)).toBe("Suldaan");
    expect(matchBranch("DB-Bet", branches)).toBe("Suld DBBet");
    expect(matchBranch("1XPET", branches)).toBeNull();
  });

  it("remembers the branch the Admin chose for a name before", () => {
    expect(matchBranch("1xpet", branches, [{ sourceName: "1XPET", branchId: "MelBet" }])).toBe("MelBet");
  });

  it("debits each branch and credits the combined total to Withdrawal Money", () => {
    const rows: WithdrawalRow[] = [
      { sourceName: "SULDAAN ONLINE EXCHANGE", branchId: "Suldaan", amount: 1833 },
      { sourceName: "1XPET", branchId: "MelBet", amount: 57 },
      { sourceName: "DB-Bet", branchId: "Suld DBBet", amount: 140 },
    ];
    expect(withdrawalTotal(rows)).toBe(2030);
    const after = applyWithdrawal({ Suldaan: 5000 }, 100, rows);
    expect(after.balances).toEqual({ Suldaan: 3167, MelBet: -57, "Suld DBBet": -140 });
    expect(after.centralBalance).toBe(2130);
  });

  it("blocks saving a row with no branch or no amount", () => {
    expect(validateWithdrawalRows([])).not.toBeNull();
    expect(validateWithdrawalRows([{ sourceName: "1XPET", branchId: null, amount: 57 }])).toContain("dooro meheradda");
    expect(validateWithdrawalRows([{ sourceName: "Suldaan", branchId: "Suldaan", amount: 0 }])).not.toBeNull();
    expect(validateWithdrawalRows([{ sourceName: "Suldaan", branchId: "Suldaan", amount: 10 }])).toBeNull();
  });

  it("lets Admin Guud and assigned staff save, but not unassigned or operations admins", () => {
    expect(canSaveSlshWithdrawal(true)).toBe(true);
    expect(canSaveSlshWithdrawal(false)).toBe(false);
    expect(canSaveSlshWithdrawal(false, "Suldaan")).toBe(true);
  });

  it("returns only the employee's own screenshot rows and hides unknown names", () => {
    const rows = [{ name: "SULDAAN ONLINE EXCHANGE", amount: 1833 }, { name: "DB-Bet", amount: 140 }, { name: "1XPET", amount: 57 }];
    expect(ownBranchWithdrawalRows(rows, { id: "Suldaan", name: "Suldaan" })).toEqual([rows[0]]);
    expect(ownBranchWithdrawalRows(rows, { id: "MelBet", name: "MelBet" }, [{ sourceName: "1XPET", branchId: "MelBet" }])).toEqual([rows[2]]);
  });
});
