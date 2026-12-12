import { describe, expect, it } from "vitest";
import { EMPTY_MERCHANT_CREDENTIALS, canAccessMerchantCredentials, normalizeMerchantCredentials } from "@/lib/merchant-credentials";

describe("merchant API keys", () => {
  it("only Admin Guud may access them", () => {
    expect(canAccessMerchantCredentials(true)).toBe(true);
    expect(canAccessMerchantCredentials(false)).toBe(false);
  });
  it("trims pasted keys and allows empty ones", () => {
    const result = normalizeMerchantCredentials({ ...EMPTY_MERCHANT_CREDENTIALS, waafi_api_key: "  API-123 \n" });
    expect(result).toEqual({ ok: true, value: { ...EMPTY_MERCHANT_CREDENTIALS, waafi_api_key: "API-123" } });
  });
  it("rejects keys with inner spaces or too long", () => {
    expect(normalizeMerchantCredentials({ ...EMPTY_MERCHANT_CREDENTIALS, edahab_secret_key: "ab cd" }).ok).toBe(false);
    expect(normalizeMerchantCredentials({ ...EMPTY_MERCHANT_CREDENTIALS, edahab_api_key: "x".repeat(501) }).ok).toBe(false);
  });
});
