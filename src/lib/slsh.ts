/**
 * SLSH (Somaliland Shilling) cash ledger rules, shared by the screen and the server.
 * This ledger is SLSH only: no exchange rate, no conversion, no other currency.
 */
export const WITHDRAWAL_ACCOUNT_NAME = "Withdrawal Money";
export const MAX_WITHDRAWAL_ROWS = 100;

/** Store a validated international number, never a hard-coded destination fallback. */
export function normalizeWithdrawalAccountNumber(value: string): string | null {
  const number = value.trim();
  return /^\+[1-9][0-9]{7,14}$/.test(number) ? number : null;
}

export function canEditWithdrawalAccount(isAdmin: boolean, isMainAdmin: boolean): boolean {
  return isAdmin && isMainAdmin;
}

export type SlshBranch = { id: string; name: string };
/** A name seen in an earlier saved screenshot and the branch the Admin chose for it. */
export type SlshAlias = { sourceName: string; branchId: string };
export type WithdrawalRow = { sourceName: string; branchId: string | null; amount: number };

const round2 = (n: number) => Math.round(n * 100) / 100;

export function formatSlsh(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const text = Math.abs(safe).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return `${safe < 0 ? "-" : ""}SLSH ${text}`;
}

/** Reads an amount exactly as written ("1,833" = 1833); commas and spaces are thousands separators. Invalid or non-positive = null. */
export function parseSlshAmount(input: string | number | null | undefined): number | null {
  if (input == null) return null;
  const value = typeof input === "number" ? input : Number(String(input).replace(/[,\s]/g, ""));
  if (!Number.isFinite(value) || value <= 0) return null;
  return round2(value);
}

export function normalizeSourceName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Picks the branch for a name written in a screenshot: first a name the Admin matched before,
 * then an exact branch name, then a branch whose name is contained in it or contains it
 * ("SULDAAN ONLINE EXCHANGE" → Suldaan, "DB-Bet" → Suld DBBet). Unknown names return null for the Admin to choose.
 */
export function matchBranch(sourceName: string, branches: readonly SlshBranch[], aliases: readonly SlshAlias[] = []): string | null {
  const key = normalizeSourceName(sourceName);
  if (!key) return null;
  const known = new Set(branches.map((b) => b.id));
  const alias = aliases.find((a) => normalizeSourceName(a.sourceName) === key && known.has(a.branchId));
  if (alias) return alias.branchId;
  let best: { id: string; score: number } | null = null;
  for (const branch of branches) {
    const name = normalizeSourceName(branch.name);
    if (!name) continue;
    if (name === key) return branch.id;
    const overlap = key.includes(name) ? name.length : key.length >= 4 && name.includes(key) ? key.length : 0;
    if (overlap >= 4 && (!best || overlap > best.score)) best = { id: branch.id, score: overlap };
  }
  return best?.id ?? null;
}

/** The combined amount credited to the central Withdrawal Money account. */
export function withdrawalTotal(rows: readonly Pick<WithdrawalRow, "amount">[]): number {
  return round2(rows.reduce((sum, row) => sum + (Number.isFinite(row.amount) && row.amount > 0 ? row.amount : 0), 0));
}

/** Returns a Somali message for the first problem, or null when the list can be saved. */
export function validateWithdrawalRows(rows: readonly WithdrawalRow[]): string | null {
  if (rows.length === 0) return "Liiska lacag-bixinta waa madhan yahay.";
  if (rows.length > MAX_WITHDRAWAL_ROWS) return `Liisku kama badnaan karo ${MAX_WITHDRAWAL_ROWS} saf.`;
  for (const row of rows) {
    const label = row.sourceName.trim() || "Saf";
    if (!row.branchId) return `${label}: dooro meheradda.`;
    if (!(Number.isFinite(row.amount) && row.amount > 0)) return `${label}: lacagta SLSH waa inay ka badnaato 0.`;
  }
  return null;
}

/**
 * The effect of "Confirm & Save": each branch balance goes down by its amount and the central
 * account goes up by the combined total, so the ledger always nets to zero. SLSH in, SLSH out.
 */
export function applyWithdrawal(
  balances: Readonly<Record<string, number>>,
  centralBalance: number,
  rows: readonly WithdrawalRow[],
): { balances: Record<string, number>; centralBalance: number } {
  const next: Record<string, number> = { ...balances };
  for (const row of rows) {
    if (!row.branchId) continue;
    next[row.branchId] = round2((next[row.branchId] ?? 0) - row.amount);
  }
  return { balances: next, centralBalance: round2(centralBalance + withdrawalTotal(rows)) };
}

/** Staff can post only to their assigned branch; Maamulaha Shaqada remains read-only. */
export function canSaveSlshWithdrawal(isMainAdmin: boolean, assignedBranchId: string | null = null): boolean {
  return isMainAdmin || Boolean(assignedBranchId);
}

/** Used after vision extraction so staff never receive other branches' screenshot rows. */
export function ownBranchWithdrawalRows<T extends { name: string }>(rows: readonly T[], branch: SlshBranch, aliases: readonly SlshAlias[] = []): T[] {
  return rows.filter((row) => matchBranch(row.name, [branch], aliases) === branch.id);
}

/** ---- MacroDroid auto-transfer to Akoonka Dhexe (the shared pool of every shop) ---- */

/** Only MacroDroid's own trigger address is accepted, so the server can never be pointed at another site. */
const MACRODROID_WEBHOOK = /^https:\/\/trigger\.macrodroid\.com\/[A-Za-z0-9-]{8,80}\/[A-Za-z0-9_.~-]{1,100}$/;
export const WEBHOOK_URL_MAX = 300;

/** A webhook address can order money out of a shop's phone, so only Admin Guud may see or change it. */
export function canManageBranchWebhooks(isMainAdmin: boolean): boolean {
  return isMainAdmin;
}

/** Empty = remove the shop's webhook. A pasted "?lambar=…&lacag=…" tail is dropped: the app adds those itself. */
export function normalizeWebhookUrl(input: string): { ok: true; url: string | null } | { ok: false; error: string } {
  const text = input.trim();
  if (!text) return { ok: true, url: null };
  const base = (text.split(/[?#]/)[0] ?? "").replace(/\/+$/, "");
  if (text.length > WEBHOOK_URL_MAX || !MACRODROID_WEBHOOK.test(base)) {
    return { ok: false, error: "Geli Webhook URL-ka MacroDroid oo sax ah (https://trigger.macrodroid.com/…/magaca)." };
  }
  return { ok: true, url: base };
}

/** +252672019612 → 0672019612, the form the USSD macro dials. Null when the saved number cannot be used. */
export function localTransferNumber(internationalNumber: string): string | null {
  const number = normalizeWithdrawalAccountNumber(internationalNumber);
  if (!number) return null;
  return number.startsWith("+252") ? `0${number.slice(4)}` : number.slice(1);
}

/** 2987.5 → "2987.5", 1833 → "1833": plain digits, no separators, never more than two decimals. */
export function transferAmountParam(amount: number): string | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return String(round2(amount));
}

/** The address the server calls: <webhook>?lambar=<Akoonka Dhexe>&lacag=<shop's owed SLSH>. */
export function buildTransferUrl(webhookUrl: string, centralNumber: string, amount: number): string | null {
  const checked = normalizeWebhookUrl(webhookUrl);
  const lambar = localTransferNumber(centralNumber);
  const lacag = transferAmountParam(amount);
  if (!checked.ok || !checked.url || !lambar || !lacag) return null;
  return `${checked.url}?lambar=${encodeURIComponent(lambar)}&lacag=${encodeURIComponent(lacag)}`;
}

export type OwedRow = { branchId: string; owed: number; stuck: boolean; failed: boolean };

export function totalOwed(rows: readonly Pick<OwedRow, "owed">[]): number {
  return round2(rows.reduce((sum, row) => sum + (row.owed > 0 ? row.owed : 0), 0));
}

/** The shared pool counts an amount only once its transfer was ordered: saved withdrawals minus what shops still owe. */
export function pooledBalance(centralLedgerBalance: number, rows: readonly Pick<OwedRow, "owed">[]): number {
  return round2(centralLedgerBalance - totalOwed(rows));
}

export type TransferStatus = "sent" | "failed" | "unknown" | "no_webhook";
export type TransferOutcome = { branchId: string; amount: number; status: TransferStatus };

/** One Somali line per result group, for the message shown after a collection. */
export function transferSummary(outcomes: readonly TransferOutcome[], nameOf: (branchId: string) => string): { ok: boolean; text: string } {
  if (outcomes.length === 0) return { ok: true, text: "Lacag hadda la diri karo ma jirto. Haddii wareejin hore natiijadeeda la hubin, Admin Guud ayaa go'aaminaya." };
  const list = (status: TransferStatus) => outcomes.filter((o) => o.status === status).map((o) => `${nameOf(o.branchId)} (${formatSlsh(o.amount)})`).join(", ");
  const parts: string[] = [];
  const sent = list("sent");
  const failed = list("failed");
  const missing = list("no_webhook");
  if (sent) parts.push(`Amarka wareejinta waa la diray ✅ ${sent}`);
  if (failed) parts.push(`Lama diri karin ❌ ${failed} — mar kale isku day`);
  const unknown = list("unknown");
  if (unknown) parts.push(`Natiijada lama hubo ⚠️ ${unknown} — hubi taleefanka meheradda; mar kale ha dirin ilaa Admin Guud go'aamiyo`);
  if (missing) parts.push(`Webhook lama dejin ⚠️ ${missing}`);
  return { ok: !failed && !missing && !unknown, text: parts.join(" • ") };
}
