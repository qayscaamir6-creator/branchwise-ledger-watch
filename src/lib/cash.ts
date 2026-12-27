/** Browser-safe rules for Dalabka Hadhaaga, Xisaabiyaha Meheradda and the duplicate Reference ID check. The database functions are the real boundary; these mirror them for the screens. */

export const CASH_KIND = "cash_request";
export type Wallet = "zaad" | "edahab";
export const WALLET_LABEL: Record<Wallet, string> = { zaad: "ZAAD", edahab: "eDahab" };
export type CashRequestStatus = "pending" | "sent" | "received" | "cancelled";
export const CASH_STATUS_LABEL: Record<CashRequestStatus, string> = {
  pending: "Wuxuu Sugayaa Lacag ⏳",
  sent: "Lacagtii Waa La Diray 💸",
  received: "Lacagtii Waa Soo Dhacday ✅",
  cancelled: "Dalabka waa la joojiyay",
};
export function toCashStatus(value: string | null | undefined): CashRequestStatus {
  return value === "sent" || value === "received" || value === "cancelled" ? value : "pending";
}
/** A cashier has at most one open request: waiting for money, or sent and waiting for the employee's confirmation. */
export function isOpenRequest(status: CashRequestStatus): boolean {
  return status === "pending" || status === "sent";
}
/** The employee confirms arrival only after Admin Guud marked the money as sent (owner's choice, 27 Dec 2026). */
export function canConfirmReceipt(status: CashRequestStatus): boolean {
  return status === "sent";
}

export const CASH_REQUEST_MIN = 1;
export const CASH_AMOUNT_MAX = 1_000_000;
export const REFERENCE_KEY_MIN = 4;
export const REFERENCE_KEY_MAX = 300;

/** "1,250.50" or "$200" → 1250.5 / 200; null when it is not a plain amount. */
export function parseMoneyInput(text: string): number | null {
  const cleaned = text.trim().replace(/[$,\s]/g, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

export function requestAmountError(text: string): string | null {
  const value = parseMoneyInput(text);
  if (value === null || value < CASH_REQUEST_MIN || value > CASH_AMOUNT_MAX) return "Geli lacag sax ah ($1 ilaa $1,000,000).";
  return null;
}

/** Same normalisation as cash_reference_key in the database: letters and digits only, upper case. */
export function referenceKey(reference: string): string {
  return reference.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

const LABELLED_ID = /\b(?:tixraac|tix|reference(?:\s*(?:id|no|number))?|ref(?:\s*(?:id|no))?|transaction\s*(?:id|no|number)|trans(?:action)?\s*id|txn\s*id|trx\s*id|tid|id)\s*[:#.=-]*\s*#?([A-Za-z0-9]{5,40})\b/i;

export type ExtractedReference = { reference: string; source: "id" | "label" | "message" };

/**
 * Finds the Reference ID in what the employee typed or pasted: a lone code is the ID itself, a pasted message is searched for a labelled ID
 * (Tix, Ref, Transaction ID…). A message without one is matched as a whole, so the very same message can still never be used twice.
 * Phone numbers are never taken as the ID, because one customer sends many payments.
 */
export function extractReference(input: string): ExtractedReference | null {
  const text = input.trim();
  if (!text) return null;
  if (!/\s/.test(text)) {
    const code = text.replace(/^#/, "");
    return referenceKey(code).length >= REFERENCE_KEY_MIN ? { reference: code, source: "id" } : null;
  }
  const match = LABELLED_ID.exec(text);
  if (match?.[1] && /\d/.test(match[1])) return { reference: match[1], source: "label" };
  const whole = referenceKey(text).slice(0, REFERENCE_KEY_MAX);
  return whole.length >= 12 ? { reference: whole, source: "message" } : null;
}

/** The dollar amount written in a pasted payment message, when there is exactly one obvious candidate first. */
export function amountInMessage(text: string): number | null {
  const match = /\$\s*([\d,]+(?:\.\d{1,2})?)/.exec(text) ?? /([\d,]+(?:\.\d{1,2})?)\s*(?:USD|\$)/i.exec(text);
  if (!match?.[1]) return null;
  const value = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(value) && value > 0 && value <= CASH_AMOUNT_MAX ? value : null;
}

export function walletInMessage(text: string): Wallet | null {
  if (/e-?dahab/i.test(text)) return "edahab";
  if (/zaad/i.test(text)) return "zaad";
  return null;
}

/** What a customer deposit does to the three balances: the wallet grows, the cashier's Mobcash shrinks by the same amount. */
export function applyDeposit(balances: { mobcash: number; zaad: number; edahab: number }, wallet: Wallet, amount: number) {
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    mobcash: round(balances.mobcash - amount),
    zaad: round(balances.zaad + (wallet === "zaad" ? amount : 0)),
    edahab: round(balances.edahab + (wallet === "edahab" ? amount : 0)),
  };
}

/** Mobcash after a confirmed top-up: the exact balance the employee read from the cashier wins over adding the amount. */
export function mobcashAfterTopup(current: number, amount: number, exactBalance: number | null): number {
  return Math.round((exactBalance ?? current + amount) * 100) / 100;
}

const pad = (n: number) => String(n).padStart(2, "0");
/** DD/MM/YYYY HH:MM:SS in Hargeisa time (UTC+3). */
export function formatCashTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const local = new Date(date.getTime() + 3 * 60 * 60 * 1000);
  return `${pad(local.getUTCDate())}/${pad(local.getUTCMonth() + 1)}/${local.getUTCFullYear()} ${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}`;
}

export function mobcashTag(mobcashId: string): string {
  return mobcashId.trim() ? `#${mobcashId.trim()}` : "#—";
}

export type DuplicateInfo = { staffName: string; createdAt: string; amount: number; wallet: Wallet | null; branchName: string; mobcashId: string };

/** The polite text the employee sends back to a customer whose payment message was already used. */
export function duplicateReply(info: DuplicateInfo, money: (n: number) => string): string {
  return `Macmiil sharaf leh, waan ka xunnahay. Fariintan lacagta ah hore ayaa loo isticmaalay: ${money(info.amount)} waxaa lagu shubay ${formatCashTime(info.createdAt)}. Mar labaad laguma shubi karo isla fariintaas. Haddii aad lacag cusub dirtay, fadlan noo soo dir fariinta cusub ee lacagtaas. Mahadsanid.`;
}
