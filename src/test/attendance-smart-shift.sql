-- Read-only database regressions for the automatic clock-in shift (06:00 / 13:30 / 23:00, East Africa Time): every row must report passed = true.
WITH cases(label, ts, requested, preferred, expected) AS (
 VALUES
 ('running day shift', '2026-12-27 05:00:00+00'::timestamptz, NULL, 'day', 'day'),
 ('day person arriving in the afternoon', '2026-12-27 12:00:00+00', NULL, 'day', 'afternoon'),
 ('night after midnight', '2026-12-26 23:00:00+00', NULL, 'night', 'night'),
 ('night person 20 minutes early', '2026-12-27 19:40:00+00', NULL, 'night', 'night'),
 ('night person 90 minutes early', '2026-12-27 18:30:00+00', NULL, 'night', 'afternoon'),
 ('day person before the night shift', '2026-12-27 19:40:00+00', NULL, 'day', 'afternoon'),
 ('requested shift that is closed is ignored', '2026-12-27 05:00:00+00', 'night', 'day', 'day'),
 ('requested running shift wins', '2026-12-27 19:40:00+00', 'afternoon', 'night', 'afternoon'),
 ('unknown shift is ignored', '2026-12-27 05:00:00+00', 'evening', NULL, 'day')
)
SELECT label, public.smart_clock_in_shift(c.ts, c.requested, c.preferred, '06:00', '13:30', '23:00') = c.expected AS passed FROM cases c;
