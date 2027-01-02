import { describe, expect, it } from "vitest";
import { activeShiftKey, DEFAULT_ATTENDANCE_SETTINGS, formatElapsed, fromZoneInput, recordPenalty, SHIFT_KEY_LABEL, shiftKeyLabel, shiftStartsError, shiftWindow, summarizeAttendance, toShiftKey, toZoneInput } from "@/lib/attendance";
import { accountOverride, featureAudiences, levelFor, roleLevel, validateModuleDraft, type PermissionRow, type RegistryRow } from "@/lib/features";
import { canSubmitDocuments, EMPTY_SUBMISSION_INFO, netMonthlyPay, submissionError, submissionPath, validateStaffFileDraft } from "@/lib/staff-files";

describe("smart attendance", () => {
  it("offers only Galabta and Habeenka, while old day records keep a historical label", () => {
    expect(SHIFT_KEY_LABEL).toEqual({ afternoon: "Galinka Galabta", night: "Galinka Habeenka" });
    expect(toShiftKey("day")).toBe("afternoon");
    expect(shiftKeyLabel("day")).toBe("Galinka Hore");
  });

  it("defaults to a 15 minute grace period and a $3.00 penalty", () => {
    expect(DEFAULT_ATTENDANCE_SETTINGS.grace_minutes).toBe(15);
    expect(DEFAULT_ATTENDANCE_SETTINGS.late_penalty).toBe(3);
  });

  it("ends each shift when the next begins and finds the shift for a moment in UTC+3", () => {
    expect(shiftWindow(DEFAULT_ATTENDANCE_SETTINGS, "night")).toEqual({ start: "23:00", end: "17:00" });
    expect(activeShiftKey(DEFAULT_ATTENDANCE_SETTINGS, new Date("2026-12-27T09:30:00Z"))).toBe("night"); // 12:30
    expect(activeShiftKey(DEFAULT_ATTENDANCE_SETTINGS, new Date("2026-12-27T14:00:00Z"))).toBe("afternoon"); // 17:00
    expect(activeShiftKey(DEFAULT_ATTENDANCE_SETTINGS, new Date("2026-12-27T00:10:00Z"))).toBe("night"); // 03:10
  });

  it("accepts two different shift starts and rejects missing or equal times", () => {
    expect(shiftStartsError("17:00", "23:00")).toBeNull();
    expect(shiftStartsError("22:00", "06:00")).toBeNull();
    expect(shiftStartsError("11:00", "11:00")).not.toBeNull();
    expect(shiftStartsError("", "23:00")).not.toBeNull();
  });

  it("sums each unwaived late record's own penalty and skips waived ones", () => {
    const rows = [
      { staff_id: "a", work_date: "2026-12-01", is_late: true, excused: false, penalty_amount: 5 },
      { staff_id: "a", work_date: "2026-12-02", is_late: true, excused: true, penalty_amount: 5 },
      { staff_id: "a", work_date: "2026-12-03", is_late: true, excused: false, penalty_amount: 3 },
      { staff_id: "a", work_date: "2026-12-04", is_late: false, excused: false, penalty_amount: 5 },
    ];
    expect(summarizeAttendance(rows, ["a"])["a"]).toEqual({ daysWorked: 4, lateCount: 2, excusedCount: 1, deduction: 8 });
    expect(recordPenalty({ is_late: true, excused: true, penalty_amount: 5 })).toBe(0);
    expect(recordPenalty({ is_late: true, excused: false, penalty_amount: 5 })).toBe(5);
  });

  it("formats the shift timer and converts corrections in UTC+3", () => {
    expect(formatElapsed(3_725_000)).toBe("01:02:05");
    expect(toZoneInput("2026-12-27T08:05:00Z")).toBe("2026-12-27T11:05");
    expect(fromZoneInput("2026-12-27T11:05")).toBe("2026-12-27T08:05:00.000Z");
    expect(fromZoneInput("")).toBeNull();
  });
});

describe("Maamulka Awoodaha", () => {
  const row: RegistryRow = { key: "slsh", label: "Lacagta SLSH", manager_default: "full", employee_default: "view", is_custom: false, hidden: false, description: "" };
  const saved: PermissionRow[] = [
    { feature_key: "slsh", audience: "employee", subject: "", level: "off" },
    { feature_key: "slsh", audience: "account", subject: "u1", level: "full" },
  ];

  it("never restricts Admin Guud, and gives others nothing while unknown", () => {
    expect(levelFor({ slsh: "off" }, "slsh", true)).toBe("full");
    expect(levelFor(undefined, "slsh", true)).toBe("full");
    expect(levelFor({ slsh: "view" }, "slsh", false)).toBe("view");
    expect(levelFor(undefined, "slsh", false)).toBe("off");
  });

  it("uses the saved role switch, then the default, and an account override on top", () => {
    expect(roleLevel(row, "employee", saved)).toBe("off");
    expect(roleLevel(row, "manager", saved)).toBe("full");
    expect(accountOverride("slsh", "u1", saved)).toBe("full");
    expect(accountOverride("slsh", "u2", saved)).toBeNull();
  });

  it("keeps staff files out of the matrix and offers custom sections to both roles", () => {
    expect(featureAudiences("staff-files")).toEqual([]);
    expect(featureAudiences("my-file")).toEqual(["employee"]);
    expect(featureAudiences("module-x")).toEqual(["manager", "employee"]);
  });

  it("requires a section name of 2 to 60 letters", () => {
    expect(validateModuleDraft(" Xawaaladda ", " ")).toEqual({ ok: true, label: "Xawaaladda", description: "" });
    expect(validateModuleDraft("X", "").ok).toBe(false);
    expect(validateModuleDraft("x".repeat(61), "").ok).toBe(false);
  });
});

describe("HR vault", () => {
  it("locks employee submissions while pending or approved", () => {
    expect(canSubmitDocuments("missing")).toBe(true);
    expect(canSubmitDocuments("rejected")).toBe(true);
    expect(canSubmitDocuments("pending")).toBe(false);
    expect(canSubmitDocuments("approved")).toBe(false);
  });

  it("needs contact details, the three documents and the accepted rules before sending", () => {
    const info = { ...EMPTY_SUBMISSION_INFO, phone: "0634411223", guarantor_name: "Faarax Cali", guarantor_phone: "0635550000" };
    expect(submissionError(info, ["id", "guarantor", "contract"], true)).toBeNull();
    expect(submissionError(info, ["id", "guarantor"], true)).toContain("Heshiiska Saxeexan");
    expect(submissionError(info, ["id", "guarantor", "contract"], false)).not.toBeNull();
    expect(submissionError({ ...info, phone: "" }, ["id", "guarantor", "contract"], true)).not.toBeNull();
  });

  it("stores a submission under the shop account, then the employee", () => {
    expect(submissionPath("acc", "staff", "id", "Kaadh.JPG", "u")).toBe("acc/staff/id-u.jpg");
  });

  it("always includes the home shop in assigned accounts and validates commission", () => {
    const draft = { fullName: "Cali Xasan", branchId: "b1", shift: "day" as const, phone: "", monthlySalary: "200", homeAddress: "", guarantorName: "", guarantorPhone: "", startDate: "", accounts: ["b2"], preferredShift: "afternoon" as const, commissionRate: "10" };
    const result = validateStaffFileDraft(draft);
    expect(result.ok && result.value.accounts).toEqual(["b1", "b2"]);
    expect(result.ok && result.value.shift).toBe("day");
    expect(validateStaffFileDraft({ ...draft, commissionRate: "140" }).ok).toBe(false);
  });

  it("deducts unwaived penalties from salary plus allowance", () => {
    expect(netMonthlyPay(250, 20, 9)).toBe(261);
    expect(netMonthlyPay(5, 0, 9)).toBe(0);
  });
});
