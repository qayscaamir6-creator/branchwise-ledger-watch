/** Browser-safe rules for the Furayaasha Merchant API card (Admin Guud only). */
export const MERCHANT_ID_MAX = 200;
export const MERCHANT_KEY_MAX = 500;

export interface MerchantCredentials {
  waafi_merchant_uid: string;
  waafi_api_user_id: string;
  waafi_api_key: string;
  edahab_api_key: string;
  edahab_secret_key: string;
}

export const MERCHANT_FIELDS: ReadonlyArray<{ key: keyof MerchantCredentials; label: string; secret: boolean; max: number }> = [
  { key: "waafi_merchant_uid", label: "Merchant UID", secret: false, max: MERCHANT_ID_MAX },
  { key: "waafi_api_user_id", label: "API User ID", secret: false, max: MERCHANT_ID_MAX },
  { key: "waafi_api_key", label: "API Key", secret: true, max: MERCHANT_KEY_MAX },
  { key: "edahab_api_key", label: "API Key", secret: true, max: MERCHANT_KEY_MAX },
  { key: "edahab_secret_key", label: "Secret Key", secret: true, max: MERCHANT_KEY_MAX },
];

export const EMPTY_MERCHANT_CREDENTIALS: MerchantCredentials = {
  waafi_merchant_uid: "",
  waafi_api_user_id: "",
  waafi_api_key: "",
  edahab_api_key: "",
  edahab_secret_key: "",
};

/** Only Admin Guud may see or save merchant keys; RLS enforces the same rule. */
export function canAccessMerchantCredentials(isMainAdmin: boolean): boolean {
  return isMainAdmin;
}

/** Trims every value (pasted keys often carry spaces) and rejects over-long or multi-line ones. */
export function normalizeMerchantCredentials(
  input: MerchantCredentials,
): { ok: true; value: MerchantCredentials } | { ok: false; error: string } {
  const value = { ...EMPTY_MERCHANT_CREDENTIALS };
  for (const field of MERCHANT_FIELDS) {
    const text = input[field.key].trim();
    if (/\s/.test(text)) return { ok: false, error: `${field.label}: furaha kuma jiri karo meel bannaan.` };
    if (text.length > field.max) return { ok: false, error: `${field.label}: aad buu u dheer yahay.` };
    value[field.key] = text;
  }
  return { ok: true, value };
}
