import { describe, expect, it } from "vitest";
import { attendanceLock, currentShiftWindow, formatCountdown, reportDeadline, teamLabel } from "@/lib/shift-enforcement";

/** A UTC+3 wall-clock time as epoch ms. */
const eat = (date: string, time: string) => Date.parse(`${date}T${time}:00+03:00`);
const DAY = "11:00:00";
const NIGHT = "23:00:00";
const staff = [
  { id: "d1", shift: "day", active: true },
  { id: "d2", shift: "day", active: true },
  { id: "n1", shift: "night", active: true },
];

describe("team labels", () => {
  it("names the two teams with their start times", () => {
    expect(teamLabel("day", DAY)).toBe("Team-ka Maalinta (11:00 AM)");
    expect(teamLabel("night", NIGHT)).toBe("Team-ka Habeenka (11:00 PM)");
  });
});

describe("which shift is on (UTC+3)", () => {
  it("starts the day shift at exactly 11:00 AM", () => {
    expect(currentShiftWindow(eat("2026-12-13", "10:59"), DAY, NIGHT).shift).toBe("night");
    const window = currentShiftWindow(eat("2026-12-13", "11:00"), DAY, NIGHT);
    expect(window).toEqual({ shift: "day", workDate: "2026-12-13", startsAt: eat("2026-12-13", "11:00"), endsAt: eat("2026-12-13", "23:00") });
  });
  it("starts the night shift at 11:00 PM and keeps its work date after midnight", () => {
    expect(currentShiftWindow(eat("2026-12-13", "23:00"), DAY, NIGHT)).toMatchObject({ shift: "night", workDate: "2026-12-13" });
    expect(currentShiftWindow(eat("2026-12-14", "03:00"), DAY, NIGHT)).toMatchObject({ shift: "night", workDate: "2026-12-13", endsAt: eat("2026-12-14", "11:00") });
  });
});

describe("shift-start check-in lock", () => {
  const dayWindow = currentShiftWindow(eat("2026-12-13", "11:00"), DAY, NIGHT);
  it("does not lock before the shift starts when the previous team is checked in", () => {
    const night = currentShiftWindow(eat("2026-12-13", "10:59"), DAY, NIGHT);
    expect(attendanceLock(night, staff, [{ staff_id: "n1", shift: "night", work_date: "2026-12-12" }]).locked).toBe(false);
  });
  const dayIn = (id: string) => ({ staff_id: id, shift: "day", work_date: "2026-12-13" });
  it("locks at 11:00 AM until the whole day team has checked in", () => {
    expect(attendanceLock(dayWindow, staff, [{ staff_id: "n1", shift: "night", work_date: "2026-12-12" }])).toEqual({ locked: true, waitingIds: ["d1", "d2"] });
    expect(attendanceLock(dayWindow, staff, [dayIn("d1")])).toEqual({ locked: true, waitingIds: ["d2"] });
    expect(attendanceLock(dayWindow, staff, [dayIn("d1"), dayIn("d2")])).toEqual({ locked: false, waitingIds: [] });
  });
  it("accepts check-ins made early, before the shift started", () => {
    expect(attendanceLock(dayWindow, staff, [dayIn("d2"), dayIn("d1")]).locked).toBe(false);
  });
  it("ignores yesterday's check-in and other teams", () => {
    expect(attendanceLock(dayWindow, staff, [{ staff_id: "d1", shift: "day", work_date: "2026-12-12" }]).locked).toBe(true);
  });
  it("can be set to unlock on the first check-in instead", () => {
    expect(attendanceLock(dayWindow, staff, [dayIn("d1")], "first").locked).toBe(false);
  });
  it("never locks a branch with nobody assigned to the team", () => {
    expect(attendanceLock(dayWindow, [{ id: "n1", shift: "night", active: true }, { id: "x", shift: "day", active: false }], []).locked).toBe(false);
  });
});

describe("report deadline", () => {
  const sentYesterday = new Set(["2026-12-12"]);
  it("stays quiet before 10:00 PM", () => {
    expect(reportDeadline(eat("2026-12-13", "21:59"), DAY, NIGHT, sentYesterday)).toEqual({ state: "ok" });
  });
  it("counts down from 10:00 PM to the 11:00 PM deadline", () => {
    expect(reportDeadline(eat("2026-12-13", "22:00"), DAY, NIGHT, sentYesterday)).toEqual({
      state: "countdown", reportDate: "2026-12-13", deadlineAt: eat("2026-12-13", "23:00"), msLeft: 3_600_000,
    });
  });
  it("shows no countdown once the day's report is sent", () => {
    expect(reportDeadline(eat("2026-12-13", "22:30"), DAY, NIGHT, new Set(["2026-12-12", "2026-12-13"]))).toEqual({ state: "ok" });
  });
  it("locks after 11:00 PM without a report, and stays locked the next morning", () => {
    expect(reportDeadline(eat("2026-12-13", "23:00"), DAY, NIGHT, sentYesterday)).toEqual({ state: "locked", reportDate: "2026-12-13", deadlineAt: eat("2026-12-13", "23:00") });
    expect(reportDeadline(eat("2026-12-14", "11:30"), DAY, NIGHT, sentYesterday)).toMatchObject({ state: "locked", reportDate: "2026-12-13" });
  });
  it("unlocks as soon as the missing report is sent", () => {
    expect(reportDeadline(eat("2026-12-14", "00:30"), DAY, NIGHT, new Set(["2026-12-13"]))).toEqual({ state: "ok" });
  });
  it("formats the countdown as minutes and seconds", () => {
    expect(formatCountdown(45 * 60_000 + 12_000)).toBe("45:12");
    expect(formatCountdown(-5)).toBe("00:00");
  });
});
