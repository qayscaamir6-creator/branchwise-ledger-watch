import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleSmsBalanceSync } from "@/lib/sms-balance.server";
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), read: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: mocks.rpc, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.read }) }) }) } }));
const key = "a".repeat(64);
const request = (shop = "Suldaan", sms = "ZAAD Tix: 123456 Hadhaagaagu waa SLSH 69,677.4") => new Request(`http://localhost/api/public/sms-balance-sync?${new URLSearchParams({ key, meherad: shop, sms })}`);
beforeEach(() => { vi.clearAllMocks(); mocks.read.mockResolvedValue({ data: { branch_id: "shop", branches: { name: "Suldaan", hidden: false } }, error: null }); mocks.rpc.mockResolvedValue({ data: "updated", error: null }); });
describe("protected SMS handler", () => {
  it("writes only the read remaining wallet balance and returns no private data", async () => {
    const response = await handleSmsBalanceSync(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ ok: true, status: "updated", message: "Hadhaaga waa la cusboonaysiiyay ✅" });
    expect(mocks.rpc).toHaveBeenCalledWith("apply_sms_balance_sync", expect.objectContaining({ _shop: "Suldaan", _wallet: "zaad", _currency: "SLSH", _balance: 69677.4 }));
  });
  it("rejects a key for another shop before any write", async () => { expect((await handleSmsBalanceSync(request("Buundo"))).status).toBe(401); expect(mocks.rpc).not.toHaveBeenCalled(); });
  it("rejects no key and unreadable balance without writing", async () => {
    expect((await handleSmsBalanceSync(new Request("http://localhost/api/public/sms-balance-sync?meherad=Suldaan&sms=ZAAD"))).status).toBe(400);
    expect((await handleSmsBalanceSync(request("Suldaan", "ZAAD Waxaad SLSH 50 ka heshay"))).status).toBe(422);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("acknowledges retries and older messages without exposing figures", async () => {
    for (const status of ["duplicate", "stale"]) { mocks.rpc.mockResolvedValue({ data: status, error: null }); const r = await handleSmsBalanceSync(request()); expect(r.status).toBe(200); expect(await r.json()).toMatchObject({ status }); }
  });
  it("accepts POST JSON with the original SMS arrival timestamp", async () => {
    await handleSmsBalanceSync(new Request("http://localhost/api/public/sms-balance-sync", { method: "POST", body: JSON.stringify({ key, meherad: "Suldaan", sms: "eDahab balance $5", timestamp: "2026-12-27T01:00:00Z" }) }));
    expect(mocks.rpc).toHaveBeenCalledWith("apply_sms_balance_sync", expect.objectContaining({ _event_at: "2026-12-27T01:00:00.000Z", _wallet: "edahab", _currency: "USD", _balance: 5 }));
  });
  it("fails closed on lookup failure and refuses hidden shops", async () => {
    mocks.read.mockResolvedValue({ data: null, error: { message: "network" } }); expect((await handleSmsBalanceSync(request())).status).toBe(503);
    mocks.read.mockResolvedValue({ data: { branches: { name: "Suldaan", hidden: true } }, error: null }); expect((await handleSmsBalanceSync(request())).status).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});