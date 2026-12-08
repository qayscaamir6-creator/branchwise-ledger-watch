# Suldaan Smart Roadmap

- [x] Refresh Admin homepage with signature-color icon navigation and compact financial summary cards; verify phone and desktop views.

- [x] Add and verify Admin account password changes, employee deletion, and shop name editing.

- [x] Core 8-branch + 1 Admin auth, accounting ledger, voice note recording/playback, and WhatsApp Business alert + webhook inbox
- [x] Add per-branch `target_amount` (Xisaabta Laga Rabo) editable by Admin
- [x] Enforce Target Amount check on Send (client + server): block save/WhatsApp when below target, play loud siren alarm + show red deficit warning with shortfall amount
- [x] Add unit tests for target amount enforcement and shortfall calculation
- [x] WhatsApp Business alerts — dropped by the owner in favour of built-in messaging.
- [x] Built-in real-time messaging: branch/Admin messages, receipt attachments, instant alerts for new messages and ledger entries, live ledger updates; remove WhatsApp code.
- [x] Branch entry form: one amount in and one amount out (the seven-field breakdown was removed at the owner's request)
- [x] Set up permanent Admin for the owner's requested account.
- [ ] Set up the seven permanent branch accounts — waits on the owner choosing each branch's password in Akoonnada (888Star already has one).
- [x] Seven named branches with target minimum balances; low-balance alarm and congratulation alerts (cards, sound, automatic messages).
- [x] Verify Admin target editing and branch below/equal target submission with signed-in test user.
## Permissions and visibility (requested 7 Dec 2026)
- [x] Branch accounts add and edit only their own branch's transactions (single in/out)
- [x] Every branch sees live balances, target status and recent updates of all branches, read-only
- [x] Only the Admin sends messages/announcements — replaced on 8 Dec 2026 by two-way messaging below
- [x] Fariimaha: Admin voice notes and read receipts (✓ La diray / ✓✓ La arkay with time, voice played)
- [x] Username sign-in: branch name as username, 'admin' for the Admin, no email field in account creation
- [x] Add and verify a celebratory branch welcome once per login, with logo, Somali greeting, and Bilaab Shaqada dismissal (phone/desktop, reload, and second password login).
- [x] Xaadiriska (revised 8 Dec): Admin-managed staff list per branch/shift, day (11:00) and night (23:00) deadlines editable by Admin, 'Iska Xaadiiri' check-in on the shared branch phone with server time, 'Daahay ⏰' + $3 penalty, Admin tab with staff management, daily live log, monthly per-staff summary and waive.
- [x] Verify official attendance deadlines with no grace period, shared-phone check-in, monthly penalties, waivers and Admin shift editing.
## Second Admin / Maamulaha Shaqada (requested 8 Dec 2026)
- [x] Second Admin account (username + password, no email) created by the Main Admin in Akoonnada; Main Admin protected; action log (Diiwaanka Falalka) and message tags per Admin
- [x] Second Admin shown as 'MAAMULAHA SHAQADA & SHAQAALAHA' with golden 'Maamulaha Shaqada' badge; tags read 'Maamulaha Shaqada'; Admins can edit branch transactions
## Madasha Wada-hadalka (requested 8 Dec 2026)
- [x] Two-way messaging: every branch, the Admin and the Operations Manager send text, voice notes and receipts; shared room 'Madasha Guud (Shirkadda)' plus a private chat per branch with the Admin; sender badges in role/branch colours; read receipts both ways.
