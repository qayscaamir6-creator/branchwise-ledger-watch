/** Browser-safe rules for Dalabka Hadhaaga, Xisaabiyaha Meheradda and the duplicate Reference ID check. The database functions are the real boundary; these mirror them for the screens. */

export const CASH_KIND = "cash_request";
export type Wallet = "zaad" | "edahab";
export const WALLET_LABEL: Record<Wallet, string> = { zaad: "ZAAD", edahab: "eDahab" };
export type CashRequestStatus = "pending" | "sent" | "received" | "cancelled";
export const CASH_STATUS_LABEL: Record<CashRequestStatus, string> = {
  pending: "Wuxuu Sugayaa Lacag ⏳",
  sent: "Lacagtii Waa La Diray — Sugaya Refresh ⏳",
  received: "Lacagtii Waa Soo Dhacday ✅",
  cancelled: "Dalabka waa la joojiyay",
};
export function toCashStatus(value: string | null | undefined): CashRequestStatus {
  return value === "sent" || value === "received" || value === "cancelled" ? value : "pending";
}
/** A cashier has at most one open request: waiting for money, or sent and waiting for the employee's managment.io refresh screenshot. */
export function isOpenRequest(status: CashRequestStatus): boolean {
  return status === "pending" || status === "sent";
}
/** The employee uploads the refresh screenshot only after Admin Guud marked the money as sent (owner's choice, 27 Dec 2026). */
export function awaitsRefresh(status: CashRequestStatus): boolean {
  return status === "sent";
}

/** "Deji Cashier-ka" (Mobcash ID, starting balances, warning threshold) belongs to Admin Guud alone; nobody else types a balance. */
export function canSetupCashier(isMainAdmin: boolean): boolean {
  return isMainAdmin;
}

export const DEFAULT_CASH_THRESHOLD = 100;
/** "Getting low" starts at one and a half times the threshold. */
export const CASH_LOW_MARGIN = 1.5;
export type CashHealth = "critical" | "low" | "unset" | "ok";
export const CASH_HEALTH_LABEL: Record<CashHealth, string> = {
  critical: "🔴 U Baahan Dalab Degdeg ah 🚨",
  low: "🟡 Wuu Soo Yaraanayaa ⚠️",
  unset: "⚙️ Weli lama dejin",
  ok: "🟢 Hadhaa Ku Filan",
};
/** Compares the live Mobcash balance with the cashier's warning threshold. A cashier Admin Guud never set up is not an alarm. */
export function cashHealth(cashier: { mobcash: number; threshold: number; mobcashId: string }): CashHealth {
  if (cashier.mobcashId.trim() === "" && cashier.mobcash === 0) return "unset";
  if (cashier.mobcash <= cashier.threshold) return "critical";
  if (cashier.mobcash <= cashier.threshold * CASH_LOW_MARGIN) return "low";
  return "ok";
}
const HEALTH_ORDER: Record<CashHealth, number> = { critical: 0, low: 1, unset: 2, ok: 3 };
/** Cashiers that need a top-up first; the list order is kept inside each group. */
export function sortByNeed<T extends { mobcash: number; threshold: number; mobcashId: string }>(cashiers: readonly T[]): T[] {
  return cashiers.map((row, index) => ({ row, index })).sort((a, b) => HEALTH_ORDER[cashHealth(a.row)] - HEALTH_ORDER[cashHealth(b.row)] || a.index - b.index).map((item) => item.row);
}
export function thresholdError(text: string): string | null {
  const value = parseMoneyInput(text);
  return value === null || value < 0 || value > 10_000_000 ? "Geli Xadka Digniinta Hadhaaga oo sax ah (tusaale 100)." : null;
}

/** "#1234 567" and "1234567" are the same cashier. */
export function mobcashIdKey(id: string): string {
  return id.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}
export type RefreshReading = { found: boolean; mobcashId: string; balance: number };
/**
 * Decides whether a managment.io refresh screenshot may update a cashier: it must show this cashier's Mobcash ID and a plain balance.
 * A screenshot of another cashier, or a cashier without a saved ID, is refused, so nobody can prove a top-up with the wrong screen.
 */
export function checkRefreshReading(expectedMobcashId: string, reading: RefreshReading): { ok: true; balance: number } | { ok: false; error: string } {
  const expected = mobcashIdKey(expectedMobcashId);
  if (expected === "") return { ok: false, error: "Admin Guud weli ma dejin Mobcash ID-ga Cashier-kan. Marka hore ha dejiyo \"Deji Cashier-ka\"." };
  if (!reading.found || mobcashIdKey(reading.mobcashId) === "" || !Number.isFinite(reading.balance) || reading.balance < 0 || reading.balance > 10_000_000) {
    return { ok: false, error: "Sawirka lama akhrin karin. Soo geli sawir cad oo ay ka muuqdaan Mobcash ID-ga iyo Balance-ka managment.io." };
  }
  if (mobcashIdKey(reading.mobcashId) !== expected) {
    return { ok: false, error: `Sawirkani waa Cashier kale (#${reading.mobcashId.trim().replace(/^#/, "")}). Soo geli sawirka Cashier-ka #${expectedMobcashId.trim()}.` };
  }
  return { ok: true, balance: Math.round(reading.balance * 100) / 100 };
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

export type CashScreenshotRow = { name: string; mobcashId: string; balance: number; isMasteragent: boolean };
export type CashRefreshMatch = { branchId: string; branchName: string; mobcashId: string; oldBalance: number; balance: number };
export type CashRefreshReview = { reviewId: string | null; rows: CashRefreshMatch[]; blocked?: CashRefreshMatch[]; unmatched: { mobcashId: string; balance: number }[] };
/** Exact ID matches only; never guess by names, parentage or order. Duplicate IDs on either side are ambiguous. */
export function matchCashScreenshot(rows: CashScreenshotRow[], branches: { id: string; name: string; mobcashId: string; mobcash: number }[]): { rows: CashRefreshMatch[]; unmatched: { mobcashId: string; balance: number }[] } {
  const candidates = rows.filter(row => !row.isMasteragent && !/master\s*agent/i.test(row.name) && mobcashIdKey(row.mobcashId) !== "" && Number.isFinite(row.balance) && row.balance >= 0 && row.balance <= 10_000_000);
  const matches: CashRefreshMatch[] = [];
  const unmatched: { mobcashId: string; balance: number }[] = [];
  for (const row of candidates) {
    const key = mobcashIdKey(row.mobcashId);
    const exact = branches.filter(branch => mobcashIdKey(branch.mobcashId) === key);
    const branch = exact[0];
    if (exact.length === 1 && branch && candidates.filter(other => mobcashIdKey(other.mobcashId) === key).length === 1) {
      matches.push({ branchId: branch.id, branchName: branch.name, mobcashId: key, oldBalance: branch.mobcash, balance: Math.round(row.balance * 100) / 100 });
    } else unmatched.push({ mobcashId: key, balance: row.balance });
  }
  return { rows: matches, unmatched };
}
export function cashBalanceChange(before: number, after: number): { symbol: string; amount: number } {
  return { symbol: after > before ? "▲" : after < before ? "▼" : "—", amount: Math.abs(Math.round((after - before) * 100) / 100) };
}
