/** Browser-safe shift rules: which team is on, when the check-in lock applies and when the daily report is due. */
import type { AttendanceRow, Shift, StaffRow } from "./attendance";

/** Africa/Mogadishu (Hargeisa, East Africa Time) is UTC+3 all year. */
const ZONE_OFFSET_MS = 3 * 3_600_000;
const DAY_MS = 86_400_000;
const DEFAULT_DAY_MINUTES = 11 * 60;
const DEFAULT_NIGHT_MINUTES = 23 * 60;
/** The report countdown starts this long before the shift change. */
export const REPORT_WARNING_MS = 3_600_000;

export const TEAM_LABEL: Record<Shift, string> = { day: "Team-ka Maalinta", night: "Team-ka Habeenka" };

export function staffShift(shift: string): Shift {
  return shift === "night" ? "night" : "day";
}

function minutesOf(time: string | null | undefined, fallback: number): number {
  const match = /^(\d{1,2}):(\d{2})/.exec(time ?? "");
  if (!match) return fallback;
  const value = Number(match[1]) * 60 + Number(match[2]);
  return value >= 0 && value < 1440 ? value : fallback;
}

/** "23:00:00" -> "11:00 PM". */
export function formatShiftTime(time: string | null | undefined, shift: Shift): string {
  const minutes = minutesOf(time, shift === "night" ? DEFAULT_NIGHT_MINUTES : DEFAULT_DAY_MINUTES);
  const hour = Math.floor(minutes / 60);
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12}:${String(minutes % 60).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

/** "Team-ka Maalinta (11:00 AM)", using the branch's own shift start time. */
export function teamLabel(shift: Shift, time: string | null | undefined): string {
  return `${TEAM_LABEL[shift]} (${formatShiftTime(time, shift)})`;
}

export type ShiftWindow = {
  shift: Shift;
  /** The calendar day (YYYY-MM-DD, UTC+3) the shift started on; attendance and the report use it. */
  workDate: string;
  startsAt: number;
  endsAt: number;
};

/** The shift that is on at `nowMs`; mirrors shift_for_time in the database (equal times = night all day). */
export function currentShiftWindow(nowMs: number, dayTime: string | null | undefined, nightTime: string | null | undefined): ShiftWindow {
  const day = minutesOf(dayTime, DEFAULT_DAY_MINUTES);
  const night = minutesOf(nightTime, DEFAULT_NIGHT_MINUTES);
  const local = nowMs + ZONE_OFFSET_MS;
  const midnight = Math.floor(local / DAY_MS) * DAY_MS;
  const minute = (local - midnight) / 60_000;
  const at = (dayOffset: number, minutes: number) => midnight + dayOffset * DAY_MS + minutes * 60_000 - ZONE_OFFSET_MS;
  const earlier = Math.min(day, night);
  const later = Math.max(day, night);
  const earlierShift: Shift = day <= night ? "day" : "night";
  const laterShift: Shift = earlierShift === "day" ? "night" : "day";
  let shift: Shift;
  let startsAt: number;
  let endsAt: number;
  if (earlier === later) {
    shift = "night";
    startsAt = at(minute >= earlier ? 0 : -1, earlier);
    endsAt = startsAt + DAY_MS;
  } else if (minute >= earlier && minute < later) {
    shift = earlierShift;
    startsAt = at(0, earlier);
    endsAt = at(0, later);
  } else if (minute >= later) {
    shift = laterShift;
    startsAt = at(0, later);
    endsAt = at(1, earlier);
  } else {
    shift = laterShift;
    startsAt = at(-1, later);
    endsAt = at(0, earlier);
  }
  return { shift, workDate: new Date(startsAt + ZONE_OFFSET_MS).toISOString().slice(0, 10), startsAt, endsAt };
}

/** "first": the shared phone unlocks when one team member has checked in; "all": every team member must. */
export type AttendanceLockMode = "first" | "all";
export const ATTENDANCE_LOCK_MODE: AttendanceLockMode = "all";

/** Once a shift has started, its team must check in before the branch phone can be used. */
export function attendanceLock(
  window: ShiftWindow,
  staff: ReadonlyArray<Pick<StaffRow, "id" | "shift" | "active">>,
  records: ReadonlyArray<Pick<AttendanceRow, "staff_id" | "shift" | "work_date">>,
  mode: AttendanceLockMode = ATTENDANCE_LOCK_MODE,
): { locked: boolean; waitingIds: string[] } {
  const team = staff.filter((member) => member.active && staffShift(member.shift) === window.shift);
  const present = new Set(
    records.filter((row) => staffShift(row.shift) === window.shift && row.work_date === window.workDate).map((row) => row.staff_id),
  );
  const waitingIds = team.filter((member) => !present.has(member.id)).map((member) => member.id);
  const locked = mode === "all" ? waitingIds.length > 0 : team.length > 0 && waitingIds.length === team.length;
  return { locked, waitingIds };
}

export type ReportDeadline =
  | { state: "ok" }
  | { state: "countdown"; reportDate: string; deadlineAt: number; msLeft: number }
  | { state: "locked"; reportDate: string; deadlineAt: number };

/**
 * One report per branch per day: the report for a shift's work date is due when that shift ends.
 * A missed deadline locks the screen until that report exists; the last hour shows a countdown.
 */
export function reportDeadline(
  nowMs: number,
  dayTime: string | null | undefined,
  nightTime: string | null | undefined,
  reportedDates: ReadonlySet<string>,
): ReportDeadline {
  const window = currentShiftWindow(nowMs, dayTime, nightTime);
  const previous = currentShiftWindow(window.startsAt - 1, dayTime, nightTime);
  if (!reportedDates.has(previous.workDate)) return { state: "locked", reportDate: previous.workDate, deadlineAt: window.startsAt };
  const msLeft = window.endsAt - nowMs;
  if (!reportedDates.has(window.workDate) && msLeft <= REPORT_WARNING_MS) {
    return { state: "countdown", reportDate: window.workDate, deadlineAt: window.endsAt, msLeft };
  }
  return { state: "ok" };
}

/** 2 712 000 ms -> "45:12". */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** Clock time of a deadline in UTC+3, e.g. "11:00 PM". */
export function formatDeadlineClock(atMs: number): string {
  const local = new Date(atMs + ZONE_OFFSET_MS);
  const time = `${String(local.getUTCHours()).padStart(2, "0")}:${String(local.getUTCMinutes()).padStart(2, "0")}`;
  return formatShiftTime(time, "day");
}
