/** Browser-safe attendance rules shared by the branch check-in, the Admin attendance tab and tests. */

/** Salary deduction for each late check-in that the Admin has not waived. */
export const LATE_PENALTY_USD = 3;
/** Work days and shift deadlines are read in Somalia time; the database check-in function uses the same zone. */
export const ATTENDANCE_TIME_ZONE = "Africa/Mogadishu";
export const ATTENDANCE_LATE_KIND = "attendance_late";

export type Shift = "day" | "night";
export const SHIFTS: ReadonlyArray<Shift> = ["day", "night"];
export const SHIFT_LABEL: Record<Shift, string> = { day: "Galinka Hore", night: "Galinka Habeenka" };

export function shiftLabel(shift: string): string {
  return shift === "night" ? SHIFT_LABEL.night : SHIFT_LABEL.day;
}

export type StaffRow = {
  id: string;
  branch_id: string;
  full_name: string;
  shift: string;
  active: boolean;
};

export type AttendanceRow = {
  id: string;
  branch_id: string;
  staff_id: string | null;
  shift: string;
  work_date: string;
  clock_in_at: string;
  clock_out_at: string | null;
  shift_start_time: string | null;
  is_late: boolean;
  late_minutes: number;
  excused: boolean;
};

export const ATTENDANCE_COLUMNS =
  "id, branch_id, staff_id, shift, work_date, clock_in_at, clock_out_at, shift_start_time, is_late, late_minutes, excused";

export type AttendanceSummary = {
  daysWorked: number;
  /** Late check-ins that count toward the deduction. */
  lateCount: number;
  /** Late check-ins the Admin waived; they cost nothing. */
  excusedCount: number;
  deduction: number;
};

/** Per staff member: distinct days worked, late count and the deduction (late count x $3, waived lates excluded). */
export function summarizeAttendance(
  rows: ReadonlyArray<Pick<AttendanceRow, "staff_id" | "work_date" | "is_late" | "excused">>,
  staffIds: ReadonlyArray<string>,
): Record<string, AttendanceSummary> {
  const out: Record<string, AttendanceSummary> = {};
  const days: Record<string, Set<string>> = {};
  for (const id of staffIds) {
    out[id] = { daysWorked: 0, lateCount: 0, excusedCount: 0, deduction: 0 };
    days[id] = new Set();
  }
  for (const row of rows) {
    const summary = row.staff_id ? out[row.staff_id] : undefined;
    if (!summary || !row.staff_id) continue;
    days[row.staff_id]?.add(row.work_date);
    if (row.is_late) {
      if (row.excused) summary.excusedCount += 1;
      else summary.lateCount += 1;
    }
  }
  for (const id of staffIds) {
    const summary = out[id];
    if (!summary) continue;
    summary.daysWorked = days[id]?.size ?? 0;
    summary.deduction = summary.lateCount * LATE_PENALTY_USD;
  }
  return out;
}

/** "2026-12" -> first day of the month and first day of the next one (exclusive). */
export function monthRange(month: string): { from: string; toExclusive: string } {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  const year = match ? Number(match[1]) : 1970;
  const m = match ? Number(match[2]) : 1;
  const nextYear = m === 12 ? year + 1 : year;
  const nextMonth = m === 12 ? 1 : m + 1;
  const pad = (n: number) => String(n).padStart(2, "0");
  return { from: `${year}-${pad(m)}-01`, toExclusive: `${nextYear}-${pad(nextMonth)}-01` };
}

/** Today's date (YYYY-MM-DD) in the attendance time zone. */
export function todayInZone(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ATTENDANCE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** The day before a YYYY-MM-DD date. */
export function previousDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function currentMonth(now: Date = new Date()): string {
  return todayInZone(now).slice(0, 7);
}

/** Clock time (HH:MM) of a server timestamp, in the attendance time zone. */
export function formatClock(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: ATTENDANCE_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

/** "08:30:00" -> "08:30". */
export function shortTime(time: string | null | undefined): string {
  return time ? time.slice(0, 5) : "";
}
