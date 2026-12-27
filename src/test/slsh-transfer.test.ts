import { afterEach, describe, expect, it, vi } from "vitest";
import { buildTransferUrl, canManageBranchWebhooks, localTransferNumber, normalizeWebhookUrl, pooledBalance, totalOwed, transferAmountParam, transferSummary } from "@/lib/slsh";
import { sendTransferWebhook } from "@/lib/slsh-transfer.server";

const HOOK = "https://trigger.macrodroid.com/0a1b2c3d-1111-2222-3333-444455556666/suldaan";

describe("MacroDroid webhook addresses", () => {
  it("only Admin Guud may see or change them", () => {
    expect(canManageBranchWebhooks(true)).toBe(true);
    expect(canManageBranchWebhooks(false)).toBe(false);
  });
  it("accepts a MacroDroid trigger address and drops a pasted ?lambar=…&lacag=… tail", () => {
    expect(normalizeWebhookUrl(` ${HOOK}?lambar=0672019612&lacag=100 `)).toEqual({ ok: true, url: HOOK });
    expect(normalizeWebhookUrl("")).toEqual({ ok: true, url: null });
  });
  it("rejects any other site, http and look-alike hosts", () => {
    expect(normalizeWebhookUrl("https://example.com/abc12345/suldaan").ok).toBe(false);
    expect(normalizeWebhookUrl(HOOK.replace("https", "http")).ok).toBe(false);
    expect(normalizeWebhookUrl("https://trigger.macrodroid.com.evil.io/0a1b2c3d-1111/suldaan").ok).toBe(false);
    expect(normalizeWebhookUrl("https://trigger.macrodroid.com@evil.io/0a1b2c3d-1111/suldaan").ok).toBe(false);
  });
});

describe("transfer to Akoonka Dhexe", () => {
  it("dials 0672019612 for the saved +252672019612", () => {
    expect(localTransferNumber("+252672019612")).toBe("0672019612");
    expect(localTransferNumber("0672019612")).toBeNull();
  });
  it("sends the shop's owed SLSH as plain digits", () => {
    expect(transferAmountParam(1833)).toBe("1833");
    expect(transferAmountParam(2987.5)).toBe("2987.5");
    expect(transferAmountParam(0)).toBeNull();
  });
  it("builds <webhook>?lambar=0672019612&lacag=<amount>", () => {
    expect(buildTransferUrl(HOOK, "+252672019612", 1833)).toBe(`${HOOK}?lambar=0672019612&lacag=1833`);
    expect(buildTransferUrl("https://example.com/x", "+252672019612", 1833)).toBeNull();
    expect(buildTransferUrl(HOOK, "+252672019612", -5)).toBeNull();
  });
  it("counts an amount in the shared pool only once it is no longer owed", () => {
    const owed = [{ owed: 140 }, { owed: 57 }];
    expect(totalOwed(owed)).toBe(197);
    expect(pooledBalance(2030, owed)).toBe(1833);
    expect(pooledBalance(2030, [])).toBe(2030);
  });
  it("summarises sent, failed and missing-webhook shops", () => {
    const names: Record<string, string> = { a: "Suldaan", b: "WinWin", c: "MelBet" };
    const summary = transferSummary([{ branchId: "a", amount: 1833, status: "sent" }, { branchId: "b", amount: 57, status: "failed" }, { branchId: "c", amount: 140, status: "no_webhook" }], (id) => names[id] ?? "Meherad");
    expect(summary.ok).toBe(false);
    expect(summary.text).toContain("Suldaan (SLSH 1,833)");
    expect(summary.text).toContain("Lama diri karin ❌ WinWin (SLSH 57)");
    expect(summary.text).toContain("Webhook lama dejin ⚠️ MelBet (SLSH 140)");
    expect(transferSummary([{ branchId: "a", amount: 1833, status: "sent" }], () => "Suldaan").ok).toBe(true);
  });
});

describe("calling the phone", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("reports success only when MacroDroid accepts the trigger", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await sendTransferWebhook(`${HOOK}?lambar=0672019612&lacag=1833`)).toEqual({ result: "sent", error: "" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${HOOK}?lambar=0672019612&lacag=1833`);
  });
  it("treats a clear refusal as not delivered, which may be retried", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("no", { status: 404 })));
    expect((await sendTransferWebhook(HOOK)).result).toBe("not_delivered");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 302 })));
    expect((await sendTransferWebhook(HOOK)).result).toBe("not_delivered");
  });
  it("treats a timeout, a dropped connection or a server error as unknown, never as failed, so the money is not ordered twice", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("timeout")));
    expect((await sendTransferWebhook(HOOK)).result).toBe("unknown");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("oops", { status: 502 })));
    expect((await sendTransferWebhook(HOOK)).result).toBe("unknown");
    const summary = transferSummary([{ branchId: "a", amount: 57, status: "unknown" }], () => "WinWin");
    expect(summary.ok).toBe(false);
    expect(summary.text).toContain("Natiijada lama hubo ⚠️ WinWin (SLSH 57)");
    expect(summary.text).not.toContain("mar kale isku day");
  });
});
