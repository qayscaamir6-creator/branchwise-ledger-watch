import { describe, expect, it } from "vitest";
import { amountInMessage, applyDeposit, awaitsRefresh, canSetupCashier, cashHealth, checkRefreshReading, duplicateReply, extractReference, isOpenRequest, sortByNeed, thresholdError, parseMoneyInput, referenceKey, requestAmountError, walletInMessage } from "@/lib/cash";

describe("top-up requests", () => {
  it("accepts a $200 request and rejects zero, text and huge amounts", () => {
    expect(requestAmountError("200")).toBeNull();
    expect(requestAmountError("$200")).toBeNull();
    expect(requestAmountError("0")).not.toBeNull();
    expect(requestAmountError("abc")).not.toBeNull();
    expect(requestAmountError("2000000")).not.toBeNull();
    expect(parseMoneyInput("1,250.50")).toBe(1250.5);
  });
  it("asks for the refresh screenshot only after Admin Guud marked the money as sent", () => {
    expect(awaitsRefresh("pending")).toBe(false);
    expect(awaitsRefresh("sent")).toBe(true);
    expect(awaitsRefresh("received")).toBe(false);
    expect(isOpenRequest("pending")).toBe(true);
    expect(isOpenRequest("cancelled")).toBe(false);
  });
  it("lets only Admin Guud open Deji Cashier-ka", () => {
    expect(canSetupCashier(true)).toBe(true);
    expect(canSetupCashier(false)).toBe(false);
    expect(thresholdError("100")).toBeNull();
    expect(thresholdError("-5")).not.toBeNull();
  });
});

describe("managment.io refresh screenshot", () => {
  it("takes the exact new balance when the screenshot shows this cashier's Mobcash ID", () => {
    expect(checkRefreshReading("1234567", { found: true, mobcashId: "#1234567", balance: 412.456 })).toEqual({ ok: true, balance: 412.46 });
  });
  it("refuses another cashier's screenshot, an unreadable one and a cashier without a saved ID", () => {
    expect(checkRefreshReading("1234567", { found: true, mobcashId: "7654321", balance: 400 }).ok).toBe(false);
    expect(checkRefreshReading("1234567", { found: false, mobcashId: "", balance: 0 }).ok).toBe(false);
    expect(checkRefreshReading("1234567", { found: true, mobcashId: "1234567", balance: -1 }).ok).toBe(false);
    expect(checkRefreshReading("", { found: true, mobcashId: "1234567", balance: 400 }).ok).toBe(false);
  });
});

describe("low-balance status", () => {
  const at = (mobcash: number, mobcashId = "1") => ({ mobcash, threshold: 100, mobcashId });
  it("is critical at or below the $100 threshold, low when nearing it, otherwise healthy", () => {
    expect(cashHealth(at(100))).toBe("critical");
    expect(cashHealth(at(40))).toBe("critical");
    expect(cashHealth(at(120))).toBe("low");
    expect(cashHealth(at(150))).toBe("low");
    expect(cashHealth(at(150.01))).toBe("ok");
    expect(cashHealth(at(0, ""))).toBe("unset");
  });
  it("pins critical cashiers at the top, then the ones getting low", () => {
    expect(sortByNeed([at(900, "a"), at(120, "b"), at(10, "c"), at(130, "d")]).map((row) => row.mobcashId)).toEqual(["c", "b", "d", "a"]);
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
