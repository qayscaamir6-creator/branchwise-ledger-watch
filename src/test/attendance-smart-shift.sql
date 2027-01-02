-- Read-only database regressions for automatic clock-in with two shifts (13:30 / 23:00, East Africa Time): every row must report passed = true.
WITH cases(label, ts, requested, preferred, expected) AS (
 VALUES
 ('night running before Galabta', '2026-12-27 05:00:00+00'::timestamptz, NULL, 'afternoon', 'night'),
 ('afternoon running', '2026-12-27 12:00:00+00', NULL, 'afternoon', 'afternoon'),
 ('night after midnight', '2026-12-26 23:00:00+00', NULL, 'night', 'night'),
 ('night person 20 minutes early', '2026-12-27 19:40:00+00', NULL, 'night', 'night'),
 ('night person 90 minutes early', '2026-12-27 18:30:00+00', NULL, 'night', 'afternoon'),
 ('afternoon person before Habeenka', '2026-12-27 19:40:00+00', NULL, 'afternoon', 'afternoon'),
 ('requested night while Galabta runs is ignored', '2026-12-27 12:00:00+00', 'night', 'afternoon', 'afternoon'),
 ('requested running shift wins', '2026-12-27 19:40:00+00', 'afternoon', 'night', 'afternoon'),
 ('removed morning request is ignored', '2026-12-27 12:00:00+00', 'day', 'day', 'afternoon'),
 ('unknown shift is ignored', '2026-12-27 12:00:00+00', 'evening', NULL, 'afternoon')
)
SELECT label, public.smart_clock_in_shift(c.ts, c.requested, c.preferred, '06:00', '13:30', '23:00') = c.expected AS passed FROM cases c;
