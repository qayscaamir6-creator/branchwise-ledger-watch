import { describe, expect, it } from "vitest";
import { readSmsBalance, smsBalanceLink, smsEventIdentity, smsEventTime } from "@/lib/sms-balance";

describe("SMS live balance reading", () => {
  it("reads the owner's ZAAD Shilling remaining balance, not the transfer", () => {
    const sms = "[-ZAAD SHILLING-]Tix: 202011193928117, Waxaad SLSH2,987.5 ugu shubtay 252634895829, Hadhaagaagu waa SLSH 69,677.4.Ka adeego Website-ka Telesom";
    expect(readSmsBalance(sms)).toMatchObject({ wallet: "zaad", currency: "SLSH", balance: 69677.4, reference: "202011193928117" });
  });
  it("reads eDahab dollar and Shilling balances equally, including zero", () => {
    expect(readSmsBalance("eDahab: Waxaad heshay $10. Your balance is $122.45. Transaction ID: 99817263")).toMatchObject({ wallet: "edahab", currency: "USD", balance: 122.45 });
    expect(readSmsBalance("eDahab Hadhaagaagu waa 0 SLSH")).toMatchObject({ wallet: "edahab", currency: "SLSH", balance: 0 });
  });
  it("refuses ambiguous messages, unknown wallets, unlabelled amounts and malformed numbers", () => {
    for (const text of ["ZAAD Waxaad $200 ka heshay", "Hadhaagaagu waa $50", "ZAAD eDahab Hadhaagaagu waa $50", "ZAAD balance $50 balance $60", "ZAAD balance $1,2", "ZAAD balance $12.345", "ZAAD balance 500"]) expect(readSmsBalance(text)).toBeNull();
  });
  it("keeps a stable reference identity across forwarding changes", () => {
    const a = "ZAAD Tix: 123456 balance $50";
    const b = "ZAAD  Tix: 123456 balance $50. extra text";
    expect(smsEventIdentity(a, readSmsBalance(a)!)).toBe(smsEventIdentity(b, readSmsBalance(b)!));
  });
  it("uses the SMS timestamp in UTC+3 and validates real calendar dates", () => {
    expect(smsEventTime("Tar: 30/12/26 04:05:00")).toBe("2026-12-30T01:05:00.000Z");
    expect(smsEventTime("Tar: 31/02/26 04:05:00")).toBeNull();
  });
  it("encodes the exact shop name, preserves its secret and leaves sms ready for MacroDroid", () => {
    const link = smsBalanceLink("INTERNET 🛜 & Shop", "a".repeat(64));
    expect(new URL(link).searchParams.get("meherad")).toBe("INTERNET 🛜 & Shop");
    expect(new URL(link).searchParams.get("key")).toBe("a".repeat(64));
    expect(link.endsWith("&sms=")).toBe(true);
  });
});