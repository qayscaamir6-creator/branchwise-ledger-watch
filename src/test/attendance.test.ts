import { describe, expect, it } from "vitest";
import { LATE_PENALTY_USD, formatClock, monthRange, previousDay, summarizeAttendance, todayInZone } from "@/lib/attendance";

const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}`;

describe("monthly late deduction per staff member", () => {
  it("charges $3 for each late check-in (4 lates = $12)", () => {
    expect(LATE_PENALTY_USD).toBe(3);
    const rows = Array.from({ length: 10 }, (_, i) => ({ staff_id: "a", work_date: day(i + 1), is_late: i < 4, excused: false }));
    const summary = summarizeAttendance(rows, ["a", "b"]);
    expect(summary["a"]).toEqual({ daysWorked: 10, lateCount: 4, excusedCount: 0, deduction: 12 });
    expect(summary["b"]).toEqual({ daysWorked: 0, lateCount: 0, excusedCount: 0, deduction: 0 });
  });

  it("does not charge a late the Admin waived, but still counts the day worked", () => {
    const rows = [
      { staff_id: "a", work_date: day(1), is_late: true, excused: true },
      { staff_id: "a", work_date: day(2), is_late: true, excused: false },
    ];
    expect(summarizeAttendance(rows, ["a"])["a"]).toEqual({ daysWorked: 2, lateCount: 1, excusedCount: 1, deduction: 3 });
  });

  it("counts two shifts on the same date as one day worked but charges each late", () => {
    const rows = [
      { staff_id: "a", work_date: day(1), is_late: true, excused: false },
      { staff_id: "a", work_date: day(1), is_late: true, excused: false },
    ];
    expect(summarizeAttendance(rows, ["a"])["a"]).toEqual({ daysWorked: 1, lateCount: 2, excusedCount: 0, deduction: 6 });
  });
});

describe("attendance dates", () => {
  it("covers the whole selected month", () => {
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", toExclusive: "2027-01-01" });
    expect(monthRange("2026-02")).toEqual({ from: "2026-02-01", toExclusive: "2026-03-01" });
  });

  it("uses Somalia time for the work day and clock", () => {
    expect(todayInZone(new Date("2026-12-08T22:30:00Z"))).toBe("2026-12-09");
    expect(formatClock("2026-12-08T05:07:00Z")).toBe("08:07");
    expect(previousDay("2027-01-01")).toBe("2026-12-31");
  });
});
