import { describe, expect, it } from "vitest";
import { amountInMessage, applyDeposit, canConfirmReceipt, duplicateReply, extractReference, isOpenRequest, mobcashAfterTopup, parseMoneyInput, referenceKey, requestAmountError, walletInMessage } from "@/lib/cash";

describe("top-up requests", () => {
  it("accepts a $200 request and rejects zero, text and huge amounts", () => {
    expect(requestAmountError("200")).toBeNull();
    expect(requestAmountError("$200")).toBeNull();
    expect(requestAmountError("0")).not.toBeNull();
    expect(requestAmountError("abc")).not.toBeNull();
    expect(requestAmountError("2000000")).not.toBeNull();
    expect(parseMoneyInput("1,250.50")).toBe(1250.5);
  });
  it("lets the employee confirm only after Admin Guud marked the money as sent", () => {
    expect(canConfirmReceipt("pending")).toBe(false);
    expect(canConfirmReceipt("sent")).toBe(true);
    expect(canConfirmReceipt("received")).toBe(false);
    expect(isOpenRequest("pending")).toBe(true);
    expect(isOpenRequest("cancelled")).toBe(false);
  });
  it("adds the confirmed amount to Mobcash, or takes the exact balance typed", () => {
    expect(mobcashAfterTopup(35.5, 200, null)).toBe(235.5);
    expect(mobcashAfterTopup(35.5, 200, 240)).toBe(240);
  });
});

describe("customer deposit", () => {
  it("adds to ZAAD and takes the same amount from Mobcash", () => {
    expect(applyDeposit({ mobcash: 500, zaad: 100, edahab: 40 }, "zaad", 25.5)).toEqual({ mobcash: 474.5, zaad: 125.5, edahab: 40 });
  });
  it("adds to eDahab and takes the same amount from Mobcash", () => {
    expect(applyDeposit({ mobcash: 500, zaad: 100, edahab: 40 }, "edahab", 10)).toEqual({ mobcash: 490, zaad: 100, edahab: 50 });
  });
});

describe("Reference ID check", () => {
  it("treats a lone code as the ID, ignoring case, # and separators", () => {
    expect(extractReference("#ab-12345")).toEqual({ reference: "ab-12345", source: "id" });
    expect(referenceKey("ab-12345")).toBe(referenceKey("AB 12345"));
    expect(extractReference("12")).toBeNull();
  });
  it("finds a labelled ID inside a pasted message and never the customer's phone number", () => {
    const zaad = "[-ZAAD-] Waxaad $20 ka heshay 0634111222, Tix: 5839201746 Tar: 27/12/26 03:10:11";
    expect(extractReference(zaad)).toEqual({ reference: "5839201746", source: "label" });
    const edahab = "eDahab: Waxaad heshay $15.00 kana timid 0652223334. Transaction ID: 99817263";
    expect(extractReference(edahab)).toEqual({ reference: "99817263", source: "label" });
    expect(amountInMessage(zaad)).toBe(20);
    expect(amountInMessage(edahab)).toBe(15);
    expect(walletInMessage(zaad)).toBe("zaad");
    expect(walletInMessage(edahab)).toBe("edahab");
  });
  it("reads the Tix number from the owner's real ZAAD Shilling message and leaves the SLSH amount alone", () => {
    const real = "[-ZAAD SHILLING-]Tix: 202011193928117, Waxaad SLSH2,987.5 ugu shubtay 252634895829, Hadhaagaagu waa SLSH 69,677.4.Ka adeego Website-ka Telesom https://www.telesom.com";
    expect(extractReference(real)).toEqual({ reference: "202011193928117", source: "label" });
    expect(walletInMessage(real)).toBe("zaad");
    // The app's balances are in USD and SLSH is never converted, so a Shilling amount is not pre-filled.
    expect(amountInMessage(real)).toBeNull();
  });
  it("matches a message without an ID as a whole, so the same message is caught and a later one is not", () => {
    const first = extractReference("Waxaad $20 ka heshay 0634111222 Tar: 27/12/26 03:10:11");
    const again = extractReference("waxaad $20 ka heshay 0634111222  tar: 27/12/26 03:10:11");
    const later = extractReference("Waxaad $20 ka heshay 0634111222 Tar: 27/12/26 04:45:00");
    expect(first?.source).toBe("message");
    expect(referenceKey(first?.reference ?? "")).toBe(referenceKey(again?.reference ?? "x"));
    expect(referenceKey(first?.reference ?? "")).not.toBe(referenceKey(later?.reference ?? ""));
  });
  it("writes a polite Somali reply with the earlier amount and time", () => {
    const reply = duplicateReply({ staffName: "Cali", createdAt: "2026-12-27T00:10:11Z", amount: 20, wallet: "zaad", branchName: "WinWin", mobcashId: "1234567" }, (n) => `$${n.toFixed(2)}`);
    expect(reply).toContain("$20.00");
    expect(reply).toContain("27/12/2026 03:10:11");
    expect(reply).toContain("Mahadsanid");
  });
});
