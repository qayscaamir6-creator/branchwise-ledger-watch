import { describe, expect, it, vi } from "vitest";
import { cashBalanceChange, matchCashScreenshot } from "@/lib/cash";
import { readRefreshScreenshot } from "@/lib/cash.server";
vi.mock("@lovable.dev/ai-gateway", () => ({ GatewayError: class extends Error {}, streamResponse: vi.fn() }));
import { streamResponse } from "@lovable.dev/ai-gateway";
const rows = [
  { name: "Masteragent", mobcashId: "132751", balance: 221.23, isMasteragent: true },
  { name: "SULDAN ONLINE", mobcashId: "1178638", balance: 477.27, isMasteragent: false },
  { name: "BUUNDADA", mobcashId: "1382583", balance: 90.64, isMasteragent: false },
];
const branches = [{ id: "s", name: "Suldaan", mobcashId: "1178638", mobcash: 400 }, { id: "b", name: "Buundo", mobcashId: "1382583", mobcash: 100 }];
describe("uniform cashier matching", () => {
  it("matches the real sample by exact ID and excludes the parent", () => {
    const result = matchCashScreenshot(rows, [...branches, { id: "p", name: "parent", mobcashId: "132751", mobcash: 0 }]);
    expect(result.rows.map(row => [row.branchName, row.balance])).toEqual([["Suldaan", 477.27], ["Buundo", 90.64]]);
  });
  it("matches standalone cashiers without a parent", () => {
    for (const name of ["888Star", "BetWinner", "WinWin", "MelBet"]) {
      expect(matchCashScreenshot([{ name, mobcashId: "444444", balance: 30, isMasteragent: false }], [{ id: name, name, mobcashId: "444444", mobcash: 20 }]).rows[0]?.balance).toBe(30);
    }
  });
  it("refuses ambiguous duplicate IDs and unknown IDs", () => {
    expect(matchCashScreenshot([rows[1]!, rows[1]!], branches).rows).toEqual([]);
    expect(matchCashScreenshot(rows, [branches[0]!, { ...branches[0]!, id: "other" }]).rows).toEqual([]);
    expect(matchCashScreenshot(rows, []).rows).toEqual([]);
  });
  it("does not return another branch's matched balances when scope is restricted", () => {
    expect(matchCashScreenshot(rows, [branches[0]!]).rows.map(row => row.branchId)).toEqual(["s"]);
  });
  it("shows increases and decreases equally", () => {
    expect(cashBalanceChange(400, 477.27)).toEqual({ symbol: "▲", amount: 77.27 });
    expect(cashBalanceChange(100, 90.64)).toEqual({ symbol: "▼", amount: 9.36 });
    expect(cashBalanceChange(10, 10)).toEqual({ symbol: "—", amount: 0 });
  });
  it("rejects incomplete AI streams", async () => {
    vi.mocked(streamResponse).mockResolvedValue((async function* () { yield { type: "response.output_text.delta", delta: '{"rows":[]}' }; })() as never);
    await expect(readRefreshScreenshot("image")).rejects.toThrow();
  });
});
