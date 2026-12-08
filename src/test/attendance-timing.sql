-- Read-only database regressions: every row must report passed = true.
WITH cases(label, ts, deadline, shift, expected_date, expected_late, expected_minutes) AS (
 VALUES
 ('day at 11 AM', '2026-12-08 08:00:00+00'::timestamptz, '11:00'::time, 'day', '2026-12-08'::date, false, 0),
 ('day one second late', '2026-12-08 08:00:01+00', '11:00', 'day', '2026-12-08', true, 1),
 ('day before deadline', '2026-12-08 07:59:59+00', '11:00', 'day', '2026-12-08', false, 0),
 ('night at 11 PM', '2026-12-08 20:00:00+00', '23:00', 'night', '2026-12-08', false, 0),
 ('night one second late', '2026-12-08 20:00:01+00', '23:00', 'night', '2026-12-08', true, 1),
 ('night after midnight', '2026-12-08 21:30:00+00', '23:00', 'night', '2026-12-08', true, 90),
 ('Admin adjusted deadline', '2026-12-08 06:30:01+00', '09:30', 'day', '2026-12-08', true, 1)
)
SELECT label, t.work_date = c.expected_date AND t.is_late = c.expected_late AND t.late_minutes = c.expected_minutes AS passed
FROM cases c CROSS JOIN LATERAL public.attendance_shift_timing(c.ts, c.deadline, c.shift) t;