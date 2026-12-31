import { z } from "zod";
import { extractReference, walletInMessage, type Wallet } from "./cash";

export const SMS_SYNC_PATH = "/api/public/sms-balance-sync";
export const SMS_SYNC_ORIGIN = "https://suldaansmart.com";
export const smsSyncInput = z.object({
  meherad: z.string().trim().min(1).max(200),
  sms: z.string().trim().min(1).max(2000),
  key: z.string().regex(/^[a-f0-9]{64}$/),
  timestamp: z.string().max(40).optional(),
});
export type SmsBalanceReading = { wallet: Wallet; currency: "USD" | "SLSH"; balance: number; reference: string | null; eventAt: string | null };
const currency = "(?:SLSH|SHSL|USD|\\$|shillings?)";
const amount = "([0-9][0-9,.]*)";
const label = "(?:hadhaaga(?:agu)?|haraaga(?:agu)?|haraga(?:agu)?|(?:your\\s+)?(?:new\\s+)?balance)\\s*(?:waa|is|:|=)?\\s*";
const balancePattern = new RegExp(`${label}(?:(${currency})\\s*${amount}|${amount}\\s*(${currency}))`, "gi");

/** Only the explicitly labelled remaining balance, never the sent/received amount. No currency conversion. */
export function readSmsBalance(sms: string): SmsBalanceReading | null {
  const wallet = walletInMessage(sms);
  if (!wallet || (/zaad/i.test(sms) && /e-?dahab/i.test(sms))) return null;
  const matches = [...sms.matchAll(balancePattern)];
  if (matches.length !== 1) return null;
  const match = matches[0];
  if (!match) return null;
  const rawAmount = (match[2] ?? match[3] ?? "").replace(/\.$/, "");
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(rawAmount)) return null;
  const balance = Number(rawAmount.replace(/,/g, ""));
  if (!Number.isFinite(balance) || balance < 0 || balance > 1_000_000_000_000) return null;
  const unit = match[1] ?? match[4] ?? "";
  const reference = extractReference(sms);
  return { wallet, currency: /^(?:USD|\$)$/i.test(unit) ? "USD" : "SLSH", balance, reference: reference?.source === "label" ? reference.reference : null, eventAt: smsEventTime(sms) };
}

/** ZAAD Tar: DD/MM/YY HH:MM:SS is in Africa/Mogadishu (UTC+3). */
export function smsEventTime(sms: string): string | null {
  const found = /\bTar(?:iikh)?\s*:?\s*(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})\b/i.exec(sms);
  if (!found) return null;
  const day = Number(found[1]), month = Number(found[2]), rawYear = Number(found[3]);
  const year = rawYear < 100 ? 2000 + rawYear : rawYear;
  const hour = Number(found[4]), minute = Number(found[5]), second = Number(found[6]);
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day || hour > 23 || minute > 59 || second > 59) return null;
  return new Date(date.getTime() - 3 * 3600_000).toISOString();
}

export function smsBalanceLink(shop: string, key: string): string {
  const params = new URLSearchParams({ key, meherad: shop });
  return `${SMS_SYNC_ORIGIN}${SMS_SYNC_PATH}?${params.toString()}&sms=`;
}

/** Stable across delivery retries and whitespace changes; references are scoped by branch/wallet/currency in SQL. */
export function smsEventIdentity(sms: string, reading: SmsBalanceReading): string {
  return reading.reference ? `reference:${reading.reference.toUpperCase()}` : `sms:${sms.trim().replace(/\s+/g, " ")}`;
}