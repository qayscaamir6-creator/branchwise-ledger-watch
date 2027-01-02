import { describe, expect, it } from "vitest";
import { pickClockInStaff, smartShift, type AttendanceSettings } from "@/lib/attendance";

// Two shift starts in East Africa Time (UTC+3): 13:30 and 23:00.
const settings: AttendanceSettings = { grace_minutes: 30, late_penalty: 1, afternoon_start: "13:30", night_start: "23:00" };
const at = (eat: string) => new Date(`2026-12-27T${eat}:00+03:00`);

describe("automatic shift for a clock-in", () => {
  it("uses only Galabta or Habeenka, including for legacy day assignments", () => {
    expect(smartShift(settings, "day", at("08:00"))).toEqual({ key: "night", workDate: "2026-12-26" });
    expect(smartShift(settings, "afternoon", at("15:00"))).toEqual({ key: "afternoon", workDate: "2026-12-27" });
    expect(smartShift(settings, "afternoon", at("23:30"))).toEqual({ key: "night", workDate: "2026-12-27" });
  });

  it("keeps a night shift after midnight on the day it started", () => {
    expect(smartShift(settings, "night", at("02:00"))).toEqual({ key: "night", workDate: "2026-12-26" });
  });

  it("puts a person arriving within the hour before their own shift on that shift", () => {
    expect(smartShift(settings, "night", at("22:40"))).toEqual({ key: "night", workDate: "2026-12-27" });
    expect(smartShift(settings, "night", at("21:30")).key).toBe("afternoon");
    expect(smartShift(settings, "afternoon", at("22:40")).key).toBe("afternoon");
  });
});

describe("name filled in on the shared shop phone", () => {
  const cali = { id: "cali", shift: "afternoon" };
  const yaxye = { id: "yaxye", shift: "night" };
  const carafaad = { id: "carafaad", shift: "night" };
  const row = (staff_id: string, shift_key: string, clock_out_at: string | null, work_date = "2026-12-27") => ({ staff_id, shift: shift_key === "night" ? "night" : "day", shift_key, work_date, clock_out_at });

  it("fills in the only person on the account", () => {
    expect(pickClockInStaff([carafaad], [], settings, at("08:00"))).toBe("carafaad");
  });

  it("fills in the one person expected for the current shift", () => {
    expect(pickClockInStaff([cali, yaxye, carafaad], [], settings, at("15:00"))).toBe("cali");
    expect(pickClockInStaff([cali, yaxye], [row("cali", "afternoon", null)], settings, at("23:30"))).toBe("yaxye");
  });

  it("shows the person working now once nobody else is expected", () => {
    expect(pickClockInStaff([cali, yaxye], [row("cali", "afternoon", null)], settings, at("15:00"))).toBe("cali");
  });

  it("guesses nobody when two people share the shift", () => {
    expect(pickClockInStaff([cali, { id: "mustafe", shift: "afternoon" }], [], settings, at("15:00"))).toBeNull();
  });
});
