import { describe, expect, it } from "vitest";
import { STAFF_DOCS, STAFF_DOC_MAX_BYTES, callHref, canAccessStaffFiles, documentFileError, documentPath, phoneDigits, validateStaffFileDraft, whatsappHref, type StaffFileDraft } from "@/lib/staff-files";
import { RULE_COLOR_COUNT, canManageCompanyRules, canReadCompanyRules, formatRuleTime, ruleColorIndex, validateRuleDraft } from "@/lib/company-rules";

const draft: StaffFileDraft = { fullName: " Cali Xasan ", branchId: "b1", shift: "night", phone: "063 4411223", monthlySalary: "250", homeAddress: " Jigjiga Yar ", guarantorName: "Faarax", guarantorPhone: "+252 63 5550000", startDate: "2026-11-01" };
const [photo, , guarantor] = STAFF_DOCS;

describe("Faylasha Shaqaalaha", () => {
  it("opens for Admin Guud only, never for the Manager or employees", () => {
    expect(canAccessStaffFiles("admin", true)).toBe(true);
    expect(canAccessStaffFiles("admin", false)).toBe(false);
    expect(canAccessStaffFiles("branch", false)).toBe(false);
    expect(canAccessStaffFiles("unassigned", false)).toBe(false);
  });

  it("saves the trimmed details with the salary as a number", () => {
    const result = validateStaffFileDraft(draft);
    expect(result).toMatchObject({ ok: true, value: { fullName: "Cali Xasan", branchId: "b1", shift: "night", phone: "063 4411223", monthlySalary: 250, homeAddress: "Jigjiga Yar", guarantorName: "Faarax", guarantorPhone: "+252 63 5550000", startDate: "2026-11-01" } });
  });

  it("requires a name and a shop, and rejects bad phones, salaries and dates", () => {
    expect(validateStaffFileDraft({ ...draft, fullName: " " }).ok).toBe(false);
    expect(validateStaffFileDraft({ ...draft, branchId: "" }).ok).toBe(false);
    expect(validateStaffFileDraft({ ...draft, phone: "abc" }).ok).toBe(false);
    expect(validateStaffFileDraft({ ...draft, monthlySalary: "-5" }).ok).toBe(false);
    expect(validateStaffFileDraft({ ...draft, startDate: "2026-02-31" }).ok).toBe(false);
    expect(validateStaffFileDraft({ ...draft, phone: "", monthlySalary: "", startDate: "", guarantorPhone: "" }).ok).toBe(true);
  });

  it("builds Call and WhatsApp links in international form", () => {
    expect(phoneDigits("063 4411223")).toBe("252634411223");
    expect(phoneDigits("634411223")).toBe("252634411223");
    expect(callHref("+252 63 4411223")).toBe("tel:+252634411223");
    expect(whatsappHref("00252634411223")).toBe("https://wa.me/252634411223");
    expect(whatsappHref("12")).toBeNull();
  });

  it("accepts images for photos and a PDF only for the guarantor document, up to 10MB", () => {
    if (!photo || !guarantor) throw new Error("missing document kinds");
    expect(documentFileError(photo, { type: "image/jpeg", size: 1000 })).toBeNull();
    expect(documentFileError(photo, { type: "application/pdf", size: 1000 })).not.toBeNull();
    expect(documentFileError(guarantor, { type: "application/pdf", size: 1000 })).toBeNull();
    expect(documentFileError(guarantor, { type: "image/png", size: STAFF_DOC_MAX_BYTES + 1 })).not.toBeNull();
    expect(documentPath("staff-1", "id", "Passport.JPG", "u1")).toBe("staff-1/id-u1.jpg");
  });
});

describe("Xeerarka Shirkadda", () => {
  it("is readable by all employees but managed only by Admin Guud and the Manager", () => {
    expect(canReadCompanyRules("branch")).toBe(true);
    expect(canReadCompanyRules("admin")).toBe(true);
    expect(canReadCompanyRules("unassigned")).toBe(false);
    expect(canManageCompanyRules("admin")).toBe(true);
    expect(canManageCompanyRules("branch")).toBe(false);
  });

  it("requires a title and trims the rule", () => {
    expect(validateRuleDraft({ title: "  ", body: "x" }).ok).toBe(false);
    expect(validateRuleDraft({ title: " Waqtiga shaqada ", body: " 11:00 " })).toEqual({ ok: true, rule: { title: "Waqtiga shaqada", body: "11:00" } });
  });

  it("gives each rule in the list its own colour", () => {
    const colors = Array.from({ length: RULE_COLOR_COUNT }, (_, position) => ruleColorIndex(position));
    expect(colors[0]).toBe(1);
    expect(new Set(colors).size).toBe(RULE_COLOR_COUNT);
  });

  it("shows the update time in East Africa Time", () => {
    expect(formatRuleTime("2026-12-17T03:14:00Z")).toBe("17/12/2026, 06:14");
  });
});
