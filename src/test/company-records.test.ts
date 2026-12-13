import { describe, expect, it } from "vitest";
import { validateNewRecordsPin, canAccessCompanyRecords, parseRecordFields, recordMatches, validateRecordDraft } from "@/lib/company-records";

describe("XISAABTA SHIRKADA records", () => {
  it("is open to Admin Guud only", () => {
    expect(canAccessCompanyRecords(true, true)).toBe(true);
    expect(canAccessCompanyRecords(true, false)).toBe(false);
    expect(canAccessCompanyRecords(false, false)).toBe(false);
    expect(canAccessCompanyRecords(false, true)).toBe(false);
  });

  it("requires a title", () => {
    expect(validateRecordDraft({ title: "   ", body: "x", fields: [] }).ok).toBe(false);
  });

  it("trims text, keeps named fields and drops empty ones", () => {
    const result = validateRecordDraft({
      title: "  Deynta  ",
      body: " Qoraal ",
      fields: [{ label: " Lacagta ", value: " $500 " }, { label: "", value: "" }],
    });
    expect(result).toEqual({ ok: true, record: { title: "Deynta", body: "Qoraal", fields: [{ label: "Lacagta", value: "$500" }] } });
  });

  it("rejects a field value without a name", () => {
    expect(validateRecordDraft({ title: "A", body: "", fields: [{ label: "", value: "500" }] }).ok).toBe(false);
  });

  it("ignores malformed stored fields", () => {
    expect(parseRecordFields([{ label: "A", value: "1" }, { value: "x" }, null, "y", { label: "B" }])).toEqual([
      { label: "A", value: "1" },
      { label: "B", value: "" },
    ]);
    expect(parseRecordFields("nope")).toEqual([]);
  });

  it("searches titles, text and fields", () => {
    const record = { title: "Kirada", body: "Xafiiska", fields: [{ label: "Bisha", value: "Diseembar" }] };
    expect(recordMatches(record, "diseem")).toBe(true);
    expect(recordMatches(record, "")).toBe(true);
    expect(recordMatches(record, "mushahar")).toBe(false);
  });
});

describe("XISAABTA SHIRKADA Password/PIN", () => {
  it("needs at least 4 characters", () => {
    expect(validateNewRecordsPin("123", "123").ok).toBe(false);
    expect(validateNewRecordsPin("1234", "1234")).toEqual({ ok: true, pin: "1234" });
  });
  it("rejects more than 64 characters", () => {
    expect(validateNewRecordsPin("a".repeat(65), "a".repeat(65)).ok).toBe(false);
  });
  it("requires both entries to match exactly", () => {
    expect(validateNewRecordsPin("sir-1234", "sir-1235").ok).toBe(false);
    expect(validateNewRecordsPin("sir 1234", "sir 1234").ok).toBe(true);
  });
});
