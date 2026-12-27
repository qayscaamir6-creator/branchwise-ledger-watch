-- Read-only regressions for the predicate used by clock_in_accounts.
-- All rows must report passed = true; times are East Africa Time.
WITH cases(label, started, ended, next_start, checked_at, expected) AS (
 VALUES
 ('early arrival preserves previous shift', '2026-12-27 17:00+03'::timestamptz, '2026-12-27 23:00+03'::timestamptz, '2026-12-27 23:00+03'::timestamptz, '2026-12-27 22:40+03'::timestamptz, false),
 ('one instant before end remains open', '2026-12-27 17:00+03', '2026-12-27 23:00+03', '2026-12-27 23:00+03', '2026-12-27 22:59:59.999999+03', false),
 ('at scheduled end may close', '2026-12-27 17:00+03', '2026-12-27 23:00+03', '2026-12-27 23:00+03', '2026-12-27 23:00+03', true),
 ('forgotten expired shift may close', '2026-12-27 17:00+03', '2026-12-27 23:00+03', '2026-12-27 23:00+03', '2026-12-27 23:10+03', true),
 ('later colleague shift remains open', '2026-12-27 23:00+03', '2026-12-28 11:00+03', '2026-12-27 17:00+03', '2026-12-28 12:00+03', false),
 ('overnight early arrival remains open', '2026-12-27 23:00+03', '2026-12-28 11:00+03', '2026-12-28 11:00+03', '2026-12-28 10:40+03', false),
 ('overnight at end may close', '2026-12-27 23:00+03', '2026-12-28 11:00+03', '2026-12-28 11:00+03', '2026-12-28 11:00+03', true),
 ('legacy earlier row without end may close', '2026-12-26 17:00+03', NULL, '2026-12-27 23:00+03', '2026-12-27 22:40+03', true)
)
SELECT label, public.attendance_previous_shift_ended(started, ended, next_start, checked_at) = expected AS passed
FROM cases;