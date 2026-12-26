/** Browser-safe rules for Faylasha Shaqaalaha (private employee files for Admin Guud only, behind a secret). */
import { toShiftKey, type Shift, type ShiftKey } from "./attendance";

export const STAFF_DOCS_BUCKET = "staff-documents";
export const STAFF_DOC_MAX_BYTES = 10 * 1024 * 1024;
export const STAFF_NAME_MIN = 2;
export const STAFF_NAME_MAX = 80;
export const STAFF_PHONE_MAX = 30;
export const STAFF_ADDRESS_MAX = 200;
export const STAFF_SALARY_MAX = 999_999_999;

export const STAFF_DOCS = [
  { kind: "photo", column: "photo_path", label: "Sawirka Shaqaalaha", allowPdf: false },
  { kind: "id", column: "id_photo_path", label: "Kaadhka Aqoonsiga", allowPdf: false },
  { kind: "guarantor", column: "guarantor_doc_path", label: "Warqadda Damiinka", allowPdf: true },
  { kind: "contract", column: "contract_path", label: "Heshiiska Saxeexan", allowPdf: true },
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
  /** The fields below belong to the four-section HR form; a draft without them keeps the saved values. */
  preferredShift?: ShiftKey;
  jobTitle?: JobTitle;
  employmentStatus?: EmploymentStatus;
  guarantorRelation?: string;
  walletNumber?: string;
  commissionRate?: string;
  allowance?: string;
  accounts?: string[];
  checklist?: Checklist;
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
  preferredShift: ShiftKey;
  jobTitle: JobTitle;
  employmentStatus: EmploymentStatus;
  guarantorRelation: string;
  walletNumber: string;
  commissionRate: number;
  allowance: number;
  /** Accounts the employee may cover; the home shop is always one of them. */
  accounts: string[];
  checklist: Checklist;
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
  const preferredShift = toShiftKey(draft.preferredShift ?? draft.shift);
  const guarantorRelation = (draft.guarantorRelation ?? "").trim();
  if (guarantorRelation.length > STAFF_ADDRESS_MAX) return { ok: false, error: "Xogta damiinku aad bay u dheer tahay." };
  const walletNumber = (draft.walletNumber ?? "").trim();
  if (walletNumber.length > STAFF_PHONE_MAX || (walletNumber && !phoneDigits(walletNumber))) return { ok: false, error: "Lambarka ZAAD/eDahab sax ma aha." };
  const commissionRate = Number((draft.commissionRate ?? "").trim() || 0);
  if (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 100) return { ok: false, error: "Commission-ku waa inuu ahaadaa 0 ilaa 100%." };
  const allowance = Number((draft.allowance ?? "").trim().replace(/,/g, "") || 0);
  if (!Number.isFinite(allowance) || allowance < 0 || allowance > STAFF_SALARY_MAX) return { ok: false, error: "Gunnadu sax ma aha." };
  return {
    ok: true,
    value: {
      fullName, branchId: draft.branchId, shift: preferredShift === "night" ? "night" : "day", phone, monthlySalary: Math.round(monthlySalary * 100) / 100, homeAddress, guarantorName, guarantorPhone, startDate: startDate || null,
      preferredShift, jobTitle: draft.jobTitle === "manager" ? "manager" : "employee", employmentStatus: toEmploymentStatus(draft.employmentStatus), guarantorRelation, walletNumber,
      commissionRate: Math.round(commissionRate * 100) / 100, allowance: Math.round(allowance * 100) / 100,
      accounts: Array.from(new Set([draft.branchId, ...(draft.accounts ?? [])])), checklist: { ...EMPTY_CHECKLIST, ...draft.checklist },
    },
  };
}

/** Photos must be images; only the guarantor document may also be a PDF. Returns an error text or null. */
export function documentFileError(doc: { label: string; allowPdf: boolean }, file: { type: string; size: number }): string | null {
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

export type JobTitle = "employee" | "manager";
export const JOB_TITLE_LABEL: Record<JobTitle, string> = { employee: "Shaqaale", manager: "Maamulaha Shaqada" };
export type EmploymentStatus = "active" | "leave" | "stopped";
export const EMPLOYMENT_STATUSES: ReadonlyArray<EmploymentStatus> = ["active", "leave", "stopped"];
export const EMPLOYMENT_STATUS_LABEL: Record<EmploymentStatus, string> = { active: "Firfircoon 🟢", leave: "Fasax 🟡", stopped: "La Joojiyay 🔴" };
export function toEmploymentStatus(value: string | null | undefined): EmploymentStatus {
  return value === "leave" || value === "stopped" ? value : "active";
}

export const CHECKLIST_ITEMS = [
  { key: "id", label: "Kaadhka Aqoonsiga" },
  { key: "guarantor", label: "Warqadda Damiinka" },
  { key: "contract", label: "Heshiiska Saxeexan" },
  { key: "rules", label: "Xeerarka Shirkadda waa la aqbalay" },
] as const;
export type ChecklistKey = (typeof CHECKLIST_ITEMS)[number]["key"];
export type Checklist = Record<ChecklistKey, boolean>;
export const EMPTY_CHECKLIST: Checklist = { id: false, guarantor: false, contract: false, rules: false };

export function parseChecklist(value: unknown): Checklist {
  const source = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return { id: source["id"] === true, guarantor: source["guarantor"] === true, contract: source["contract"] === true, rules: source["rules"] === true };
}

/** Employee self-service ("Faylkayga & Shuruudaha"): files go to a separate private bucket until Admin Guud reviews them. */
export const SUBMISSIONS_BUCKET = "staff-submissions";
export type SubmissionStatus = "missing" | "pending" | "approved" | "rejected";
export const SUBMISSION_STATUS_LABEL: Record<SubmissionStatus, string> = {
  missing: "Dukumiintiyo ayaa dhiman ⚠️",
  pending: "La Hubinayo ⏳",
  approved: "Shuruudaha Waa Buuxiyay ✅",
  rejected: "Dib loo Celiyay ❌",
};
export function toSubmissionStatus(value: string | null | undefined): SubmissionStatus {
  return value === "pending" || value === "approved" || value === "rejected" ? value : "missing";
}
/** An employee may send (or re-send) documents only while nothing is waiting for review or approved. */
export function canSubmitDocuments(status: SubmissionStatus): boolean {
  return status === "missing" || status === "rejected";
}

export const SUBMISSION_DOCS = [
  { kind: "photo", label: "Sawirkaaga", allowPdf: false, required: false },
  { kind: "id", label: "Kaadhka Aqoonsiga", allowPdf: false, required: true },
  { kind: "guarantor", label: "Warqadda Damiinka", allowPdf: true, required: true },
  { kind: "contract", label: "Heshiiska Saxeexan", allowPdf: true, required: true },
] as const;
export type SubmissionDoc = (typeof SUBMISSION_DOCS)[number];

export const SUBMISSION_INFO_FIELDS = [
  { key: "phone", label: "Taleefankaaga", type: "tel", max: STAFF_PHONE_MAX },
  { key: "home_address", label: "Xaafadda / Degmada", type: "text", max: STAFF_ADDRESS_MAX },
  { key: "wallet_number", label: "Lambarka ZAAD / eDahab", type: "tel", max: STAFF_PHONE_MAX },
  { key: "guarantor_name", label: "Magaca Damiinka oo Buuxa", type: "text", max: STAFF_NAME_MAX },
  { key: "guarantor_phone", label: "Taleefanka Damiinka", type: "tel", max: STAFF_PHONE_MAX },
  { key: "guarantor_relation", label: "Goobta Shaqada / Xiriirka Damiinka", type: "text", max: STAFF_ADDRESS_MAX },
] as const;
export type SubmissionInfoKey = (typeof SUBMISSION_INFO_FIELDS)[number]["key"];
export type SubmissionInfo = Record<SubmissionInfoKey, string>;
export const EMPTY_SUBMISSION_INFO: SubmissionInfo = { phone: "", home_address: "", wallet_number: "", guarantor_name: "", guarantor_phone: "", guarantor_relation: "" };

export function parseSubmissionInfo(value: unknown): SubmissionInfo {
  const source = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const out = { ...EMPTY_SUBMISSION_INFO };
  for (const field of SUBMISSION_INFO_FIELDS) {
    const text = source[field.key];
    if (typeof text === "string") out[field.key] = text;
  }
  return out;
}

/** What must be in place before an employee can send the file for review. Returns an error text or null. */
export function submissionError(info: SubmissionInfo, chosen: ReadonlyArray<string>, rulesAccepted: boolean): string | null {
  if (!phoneDigits(info.phone)) return "Geli lambarkaaga taleefanka oo sax ah.";
  if (info.guarantor_name.trim().length < STAFF_NAME_MIN) return "Geli magaca damiinka oo buuxa.";
  if (!phoneDigits(info.guarantor_phone)) return "Geli taleefanka damiinka oo sax ah.";
  if (info.wallet_number.trim() && !phoneDigits(info.wallet_number)) return "Lambarka ZAAD/eDahab sax ma aha.";
  const missing = SUBMISSION_DOCS.find((doc) => doc.required && !chosen.includes(doc.kind));
  if (missing) return `Soo geli: ${missing.label}.`;
  if (!rulesAccepted) return "Calaamadee inaad aqbashay Xeerarka Shirkadda.";
  return null;
}

/** Storage path of a submitted document: under the shop account's folder, then the employee's. */
export function submissionPath(accountId: string, staffId: string, kind: string, fileName: string, uniqueId: string): string {
  const match = /\.([a-z0-9]{1,5})$/i.exec(fileName);
  return `${accountId}/${staffId}/${kind}-${uniqueId}.${(match?.[1] ?? "bin").toLowerCase()}`;
}

/** Monthly take-home shown in the HR file: salary plus allowance, less unwaived late penalties, never below zero. */
export function netMonthlyPay(monthlySalary: number, allowance: number, deductions: number): number {
  return Math.max(0, Math.round((monthlySalary + allowance - deductions) * 100) / 100);
}
