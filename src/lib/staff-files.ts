/** Browser-safe rules for Faylasha Shaqaalaha (private employee files for Admin Guud only, behind a secret). */
import type { Shift } from "./attendance";

export const STAFF_DOCS_BUCKET = "staff-documents";
export const STAFF_DOC_MAX_BYTES = 10 * 1024 * 1024;
export const STAFF_NAME_MIN = 2;
export const STAFF_NAME_MAX = 80;
export const STAFF_PHONE_MAX = 30;
export const STAFF_ADDRESS_MAX = 200;
export const STAFF_SALARY_MAX = 999_999_999;

export const STAFF_DOCS = [
  { kind: "photo", column: "photo_path", label: "Sawirka Shaqaalaha", allowPdf: false },
  { kind: "id", column: "id_photo_path", label: "Sawirka Aqoonsiga", allowPdf: false },
  { kind: "guarantor", column: "guarantor_doc_path", label: "Warqadda Damiinka", allowPdf: true },
] as const;
export type StaffDoc = (typeof STAFF_DOCS)[number];
export type StaffDocKind = StaffDoc["kind"];
export type StaffDocColumn = StaffDoc["column"];

/** Only Admin Guud opens staff files; the Manager and shop accounts never do. The database policies enforce the same rule. */
export function canAccessStaffFiles(role: string, isMainAdmin: boolean): boolean {
  return role === "admin" && isMainAdmin;
}

export interface StaffFileDraft {
  fullName: string;
  branchId: string;
  shift: Shift;
  phone: string;
  monthlySalary: string;
  homeAddress: string;
  guarantorName: string;
  guarantorPhone: string;
  startDate: string;
}

export interface StaffFileValues {
  fullName: string;
  branchId: string;
  shift: Shift;
  phone: string;
  monthlySalary: number;
  homeAddress: string;
  guarantorName: string;
  guarantorPhone: string;
  startDate: string | null;
}

export type StaffFileValidation = { ok: true; value: StaffFileValues } | { ok: false; error: string };

/**
 * Digits in international form for tel: and WhatsApp links. Local numbers
 * (a leading 0, or nine digits or fewer) get Somaliland's 252 prefix. "" when unusable.
 */
export function phoneDigits(phone: string): string {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = `252${digits.slice(1)}`;
  else if (digits.length > 0 && digits.length <= 9) digits = `252${digits}`;
  return digits.length >= 8 && digits.length <= 15 ? digits : "";
}

export function callHref(phone: string): string | null {
  const digits = phoneDigits(phone);
  return digits ? `tel:+${digits}` : null;
}

export function whatsappHref(phone: string): string | null {
  const digits = phoneDigits(phone);
  return digits ? `https://wa.me/${digits}` : null;
}

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Trims the form and rejects what cannot be saved; only the name and shop are required. */
export function validateStaffFileDraft(draft: StaffFileDraft): StaffFileValidation {
  const fullName = draft.fullName.trim();
  if (fullName.length < STAFF_NAME_MIN || fullName.length > STAFF_NAME_MAX) return { ok: false, error: `Magacu waa inuu ahaadaa ${STAFF_NAME_MIN} ilaa ${STAFF_NAME_MAX} xaraf.` };
  if (!draft.branchId) return { ok: false, error: "Dooro meheradda." };
  const phone = draft.phone.trim();
  if (phone.length > STAFF_PHONE_MAX || (phone && !phoneDigits(phone))) return { ok: false, error: "Lambarka taleefanka sax ma aha." };
  const guarantorPhone = draft.guarantorPhone.trim();
  if (guarantorPhone.length > STAFF_PHONE_MAX || (guarantorPhone && !phoneDigits(guarantorPhone))) return { ok: false, error: "Lambarka damiinka sax ma aha." };
  const salaryText = draft.monthlySalary.trim().replace(/,/g, "");
  const monthlySalary = salaryText === "" ? 0 : Number(salaryText);
  if (!Number.isFinite(monthlySalary) || monthlySalary < 0 || monthlySalary > STAFF_SALARY_MAX) return { ok: false, error: "Mushaharka bishii sax ma aha." };
  const homeAddress = draft.homeAddress.trim();
  if (homeAddress.length > STAFF_ADDRESS_MAX) return { ok: false, error: "Xaafaddu aad bay u dheer tahay." };
  const guarantorName = draft.guarantorName.trim();
  if (guarantorName.length > STAFF_NAME_MAX) return { ok: false, error: "Magaca damiinku aad buu u dheer yahay." };
  const startDate = draft.startDate.trim();
  if (startDate && !isRealDate(startDate)) return { ok: false, error: "Taariikhda bilowga sax ma aha." };
  return {
    ok: true,
    value: { fullName, branchId: draft.branchId, shift: draft.shift === "night" ? "night" : "day", phone, monthlySalary: Math.round(monthlySalary * 100) / 100, homeAddress, guarantorName, guarantorPhone, startDate: startDate || null },
  };
}

/** Photos must be images; only the guarantor document may also be a PDF. Returns an error text or null. */
export function documentFileError(doc: StaffDoc, file: { type: string; size: number }): string | null {
  const isImage = file.type.startsWith("image/");
  const isPdf = file.type === "application/pdf";
  if (!isImage && !(doc.allowPdf && isPdf)) return doc.allowPdf ? `${doc.label}: dooro sawir ama PDF.` : `${doc.label}: dooro sawir.`;
  if (file.size <= 0 || file.size > STAFF_DOC_MAX_BYTES) return `${doc.label}: faylku waa inuusan ka badnaan 10MB.`;
  return null;
}

/** Storage path inside the private bucket: always under the employee's own folder. */
export function documentPath(staffId: string, kind: StaffDocKind, fileName: string, uniqueId: string): string {
  const match = /\.([a-z0-9]{1,5})$/i.exec(fileName);
  return `${staffId}/${kind}-${uniqueId}.${(match?.[1] ?? "bin").toLowerCase()}`;
}

export function isPdfPath(path: string): boolean {
  return path.toLowerCase().endsWith(".pdf");
}

/** YYYY-MM-DD → DD/MM/YYYY, as dates are shown elsewhere in the app. */
export function formatStartDate(date: string | null): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? "");
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "—";
}

export function staffFileMatches(file: { fullName: string; phone: string; branchName: string }, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [file.fullName, file.phone, file.branchName].some((text) => text.toLowerCase().includes(q));
}
