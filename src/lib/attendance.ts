/** Browser-safe attendance rules shared by the branch check-in, the Admin attendance tab and tests. */

/** Default salary deduction for a late check-in; Admin Guud edits the live amount in Dejinta Xaadiriska, and each record keeps the amount it was given. */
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
  /** Three-way shift (day / afternoon / night); `shift` keeps the older day/night team. */
  preferred_shift?: string;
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
  shift_key: string | null;
  covered_account_ids: string[];
  /** The penalty in force when the person clocked in; it only counts while the record is late and not waived. */
  penalty_amount: number;
  scheduled_start_at: string | null;
  scheduled_end_at: string | null;
};

export const ATTENDANCE_COLUMNS =
  "id, branch_id, staff_id, shift, work_date, clock_in_at, clock_out_at, shift_start_time, is_late, late_minutes, excused, shift_key, covered_account_ids, penalty_amount, scheduled_start_at, scheduled_end_at";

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
  rows: ReadonlyArray<Pick<AttendanceRow, "staff_id" | "work_date" | "is_late" | "excused"> & { penalty_amount?: number }>,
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
      else {
        summary.lateCount += 1;
        summary.deduction += Number(row.penalty_amount ?? LATE_PENALTY_USD);
      }
    }
  }
  for (const id of staffIds) {
    const summary = out[id];
    if (!summary) continue;
    summary.daysWorked = days[id]?.size ?? 0;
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

export type ShiftKey = "day" | "afternoon" | "night";
export const SHIFT_KEYS: ReadonlyArray<ShiftKey> = ["day", "afternoon", "night"];
export const SHIFT_KEY_LABEL: Record<ShiftKey, string> = {
  day: "Galinka Subaxda",
  afternoon: "Galinka Galabta",
  night: "Galinka Habeenka",
};

export function toShiftKey(value: string | null | undefined): ShiftKey {
  return value === "night" || value === "afternoon" ? value : "day";
}

export function shiftKeyLabel(value: string | null | undefined): string {
  return SHIFT_KEY_LABEL[toShiftKey(value)];
}

export type AttendanceSettings = {
  grace_minutes: number;
  late_penalty: number;
  day_start: string;
  afternoon_start: string;
  night_start: string;
};

export const DEFAULT_ATTENDANCE_SETTINGS: AttendanceSettings = {
  grace_minutes: 15,
  late_penalty: LATE_PENALTY_USD,
  day_start: "11:00",
  afternoon_start: "17:00",
  night_start: "23:00",
};

/** Each shift ends when the next one starts, so the three always cover the whole day. */
export function shiftWindow(settings: AttendanceSettings, key: ShiftKey): { start: string; end: string } {
  const day = shortTime(settings.day_start);
  const afternoon = shortTime(settings.afternoon_start);
  const night = shortTime(settings.night_start);
  if (key === "day") return { start: day, end: afternoon };
  if (key === "afternoon") return { start: afternoon, end: night };
  return { start: night, end: day };
}

function minutesOf(time: string): number {
  const [h, m] = time.split(":");
  return Number(h ?? 0) * 60 + Number(m ?? 0);
}

/** The shift whose window holds this moment (attendance time zone). */
export function activeShiftKey(settings: AttendanceSettings, now: Date = new Date()): ShiftKey {
  const at = minutesOf(formatClock(now.toISOString()));
  for (const key of SHIFT_KEYS) {
    const { start, end } = shiftWindow(settings, key);
    const from = minutesOf(start);
    const to = minutesOf(end);
    if (from < to ? at >= from && at < to : at >= from || at < to) return key;
  }
  return "day";
}

/** Three contiguous shifts need three different start times in day → afternoon → night order around the clock. */
export function shiftStartsError(day: string, afternoon: string, night: string): string | null {
  if (![day, afternoon, night].every((t) => /^\d{2}:\d{2}$/.test(t))) return "Geli saddexda saacadood, tusaale 11:00, 17:00 iyo 23:00.";
  const d = minutesOf(day);
  const span = (to: string) => (minutesOf(to) - d + 1440) % 1440;
  if (span(afternoon) === 0 || span(night) === 0 || span(afternoon) >= span(night)) return "Galinnadu waa inay isku xigaan: Subaxda, Galabta, kadibna Habeenka.";
  return null;
}

/** Elapsed working time as HH:MM:SS. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
}

/** Server timestamp -> value of a datetime-local input in East Africa Time (UTC+3, no daylight saving). */
export function toZoneInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() + 3 * 3600_000).toISOString().slice(0, 16);
}

/** datetime-local value in East Africa Time -> ISO timestamp, or null when empty or invalid. */
export function fromZoneInput(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(`${value}:00+03:00`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** What a record costs the employee: the saved penalty while late and not waived, otherwise nothing. */
export function recordPenalty(row: Pick<AttendanceRow, "is_late" | "excused" | "penalty_amount">): number {
  return row.is_late && !row.excused ? Number(row.penalty_amount) : 0;
}

/** Work date of the shift running now: a shift that crosses midnight keeps the date it started on. */
export function activeShiftWorkDate(settings: AttendanceSettings, now: Date = new Date()): string {
  const { start, end } = shiftWindow(settings, activeShiftKey(settings, now));
  const at = minutesOf(formatClock(now.toISOString()));
  const today = todayInZone(now);
  return minutesOf(end) <= minutesOf(start) && at < minutesOf(end) ? previousDay(today) : today;
}

/**
 * Shift-start lock on the shop phone: everyone whose shift is running now must clock in first (the owner chose the whole team).
 * It reads the same shift times as the clock-in itself, so a person the lock waits for can always clock in.
 */
export function shiftTeamLock(
  key: ShiftKey,
  workDate: string,
  staff: ReadonlyArray<Pick<StaffRow, "id" | "shift" | "active" | "preferred_shift">>,
  records: ReadonlyArray<Pick<AttendanceRow, "staff_id" | "shift" | "shift_key" | "work_date">>,
): { locked: boolean; waitingIds: string[] } {
  const present = new Set(records.filter((row) => row.work_date === workDate && toShiftKey(row.shift_key ?? row.shift) === key).map((row) => row.staff_id));
  const waitingIds = staff.filter((member) => member.active && toShiftKey(member.preferred_shift ?? member.shift) === key && !present.has(member.id)).map((member) => member.id);
  return { locked: waitingIds.length > 0, waitingIds };
}

/** A person may clock in for their own shift up to this long before it starts; the database applies the same window. */
export const EARLY_CLOCK_IN_MINUTES = 60;

/**
 * The shift a clock-in lands on without anyone choosing: the person's own shift when it opens within the hour,
 * otherwise the shift running now. The database decides the same way, so the screen and the record agree.
 */
export function smartShift(settings: AttendanceSettings, preferred: string | null | undefined, now: Date = new Date()): { key: ShiftKey; workDate: string } {
  const own = toShiftKey(preferred);
  const untilOwn = (minutesOf(shiftWindow(settings, own).start) - minutesOf(formatClock(now.toISOString())) + 1440) % 1440;
  const at = minutesOf(formatClock(now.toISOString()));
  // An early arrival keeps today's date; a start time after midnight is left to the running shift.
  if (preferred && untilOwn > 0 && untilOwn <= EARLY_CLOCK_IN_MINUTES && at + untilOwn < 1440) return { key: own, workDate: todayInZone(now) };
  return { key: activeShiftKey(settings, now), workDate: activeShiftWorkDate(settings, now) };
}

/**
 * Whose name the shared shop phone fills in by itself: the only person on the account, else the one person still
 * expected for the shift, else the one person working now. With more than one possibility nobody is guessed.
 */
export function pickClockInStaff(
  staff: ReadonlyArray<{ id: string; shift: string }>,
  records: ReadonlyArray<Pick<AttendanceRow, "staff_id" | "shift" | "shift_key" | "work_date" | "clock_out_at">>,
  settings: AttendanceSettings,
  now: Date = new Date(),
): string | null {
  if (staff.length === 1) return staff[0]?.id ?? null;
  const expected = staff.filter((member) => {
    const { key, workDate } = smartShift(settings, member.shift, now);
    return toShiftKey(member.shift) === key && !records.some((row) => row.staff_id === member.id && row.work_date === workDate && toShiftKey(row.shift_key ?? row.shift) === key);
  });
  if (expected.length === 1) return expected[0]?.id ?? null;
  const working = staff.filter((member) => records.some((row) => row.staff_id === member.id && row.clock_out_at === null));
  return working.length === 1 ? (working[0]?.id ?? null) : null;
}
