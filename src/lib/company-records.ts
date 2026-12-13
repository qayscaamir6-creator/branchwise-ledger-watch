/** Browser-safe rules for XISAABTA SHIRKADA (private Admin Guud records). */
export const RECORD_TITLE_MAX = 120;
export const RECORD_BODY_MAX = 20000;
export const RECORD_FIELDS_MAX = 40;
export const RECORD_FIELD_LABEL_MAX = 80;
export const RECORD_FIELD_VALUE_MAX = 2000;

export interface RecordField {
  label: string;
  value: string;
}

export interface RecordDraft {
  title: string;
  body: string;
  fields: RecordField[];
}

export type RecordValidation = { ok: true; record: RecordDraft } | { ok: false; error: string };

/** Only Admin Guud opens this section; the database policies enforce the same rule. */
export function canAccessCompanyRecords(isAdmin: boolean, isMainAdmin: boolean): boolean {
  return isAdmin && isMainAdmin;
}

/** Reads stored custom fields defensively, dropping anything malformed. */
export function parseRecordFields(raw: unknown): RecordField[] {
  if (!Array.isArray(raw)) return [];
  const out: RecordField[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const { label, value } = item as { label?: unknown; value?: unknown };
    if (typeof label !== "string") continue;
    out.push({ label, value: typeof value === "string" ? value : "" });
  }
  return out;
}

/** Trims the draft, drops fully empty custom fields and rejects what cannot be saved. */
export function validateRecordDraft(draft: RecordDraft): RecordValidation {
  const title = draft.title.trim();
  if (!title) return { ok: false, error: "Geli cinwaanka xogta." };
  if (title.length > RECORD_TITLE_MAX) return { ok: false, error: `Cinwaanku kama badnaan karo ${RECORD_TITLE_MAX} xaraf.` };
  const body = draft.body.trim();
  if (body.length > RECORD_BODY_MAX) return { ok: false, error: "Qoraalku aad buu u dheer yahay." };
  const fields: RecordField[] = [];
  for (const field of draft.fields) {
    const label = field.label.trim();
    const value = field.value.trim();
    if (!label && !value) continue;
    if (!label) return { ok: false, error: "Qayb kasta u geli magac." };
    if (label.length > RECORD_FIELD_LABEL_MAX || value.length > RECORD_FIELD_VALUE_MAX) return { ok: false, error: `${label.slice(0, 30)}: qoraalku aad buu u dheer yahay.` };
    fields.push({ label, value });
  }
  if (fields.length > RECORD_FIELDS_MAX) return { ok: false, error: `Ugu badnaan ${RECORD_FIELDS_MAX} qaybood ayaa la oggol yahay.` };
  return { ok: true, record: { title, body, fields } };
}

/** Case-insensitive search across the title, text and custom fields. */
export function recordMatches(record: RecordDraft, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [record.title, record.body, ...record.fields.flatMap((f) => [f.label, f.value])].some((text) => text.toLowerCase().includes(q));
}

export const RECORDS_PIN_MIN = 4;
export const RECORDS_PIN_MAX = 64;

export type PinValidation = { ok: true; pin: string } | { ok: false; error: string };

/** Rules for a new XISAABTA SHIRKADA Password/PIN; set_company_records_pin enforces the same length. */
export function validateNewRecordsPin(pin: string, confirmation: string): PinValidation {
  if (pin.length < RECORDS_PIN_MIN) return { ok: false, error: `Furaha sirta ahi waa inuu ahaadaa ugu yaraan ${RECORDS_PIN_MIN} xaraf ama lambar.` };
  if (pin.length > RECORDS_PIN_MAX) return { ok: false, error: `Furaha sirta ahi kama badnaan karo ${RECORDS_PIN_MAX} xaraf.` };
  if (pin !== confirmation) return { ok: false, error: "Labada fure isma laha. Mar kale geli." };
  return { ok: true, pin };
}
