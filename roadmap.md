# Suldaan Smart Roadmap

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
- [x] Superseded by Madasha Guud: Admin and branches can now send in the shared room and privately Admin↔branch.
- [x] Fariimaha: Admin voice notes and read receipts (✓ La diray / ✓✓ La arkay with time, voice played)
- [x] Username sign-in: branch name as username, 'admin' for the Admin, no email field in account creation
- [x] Add and verify a celebratory branch welcome once per login, with logo, Somali greeting, and Bilaab Shaqada dismissal (phone/desktop, reload, and second password login).
- [x] Xaadiriska (revised 8 Dec): Admin-managed staff list per branch/shift, day (11:00) and night (23:00) deadlines editable by Admin, 'Iska Xaadiiri' check-in on the shared branch phone with server time, 'Daahay ⏰' + $3 penalty, Admin tab with staff management, daily live log, monthly per-staff summary and waive.
- [x] Verify official attendance deadlines with no grace period, shared-phone check-in, monthly penalties, waivers and Admin shift editing.
## Second Admin / Maamulaha Shaqada (requested 8 Dec 2026)
- [x] Second Admin account (username + password, no email) created by the Main Admin in Akoonnada; Main Admin protected; action log (Diiwaanka Falalka) and message tags per Admin
- [x] Second Admin shown as 'MAAMULAHA SHAQADA & SHAQAALAHA' with golden 'Maamulaha Shaqada' badge; tags read 'Maamulaha Shaqada'; Admins can edit branch transactions
## Phone push notifications (requested 8 Dec 2026)
- [x] Push for broadcast messages, direct messages and the low-balance alarm; 'Daar Ogeysiisyada' banner; tapping opens the conversation
- [ ] Confirm delivery on a real phone — waits on the owner publishing and tapping 'Oggolow' on a phone
## Madasha Guud (requested 8 Dec 2026)
- [x] Restore the shared room 'Madasha Guud' where all branches and Admins write (text, voice, receipts), private Admin↔branch chats, sender badges, two-way read receipts; push notifications follow the same routing.
## Shaxda Xisaabta Maalinlaha ah (requested 9 Dec 2026)
- [x] Replace income/expense inputs with a 4-column reconciliation table (Meheradda / Akoonka, Raasamaalka Laga Rabo, Xisaabta Xidhitaanka (Maanta), Isbeddelka) with WADARTA GUUD row and green/grey/red difference styling.
- [x] Profit box: TOTAL PROFIT, Masaariifta / Commission-ka Shaqaalaha input, Faa'iidada Nadiifta ah.
- [x] Deficit alarm: light-red rows, banner 'DIGNIIN 🚨: Lacag ayaa ka dhiman xisaabta!' listing missing amounts, siren on 'Soo dir xisaabta'.
- [x] Taariikhda + Faahfaahin fields and 'Koobi garee Warbixinta (Copy)' button after submission.
## Wadarta Maalin Kasta Hoosteeda (requested 9 Dec 2026)
- [x] Every transaction is tagged with the active work shift (Galinka Hore / Galinka Habeenka) from attendance, decided by the database.
- [x] Daily summary footer under each day's submitted entries for Admin and branches: Income Guud, Faa'iidada Laga Jaray, Raasamaalka Soo Hadhay; full branch names no longer cut off.
- [x] Push also for new branch transactions (to Admins), vibration [300, 100, 300], foreground chime + floating banner naming the sender, 'Daar Ogeysiisyada 🔔' setup card on both dashboards (10 Dec 2026).

## Six-column daily reconciliation
- [x] Lock staff rows after their first submission, restrict all table numbers to General Admin, and verify full shared read-only visibility.
- [x] Separate submitted amounts, Admin-only deductions, calculated remaining balance and profit/loss; preserve shifts and existing records.
- [x] Verify calculations, access protection, saved values and phone layout.
- [x] Ring the deficit alarm only for a positive submitted amount below target; zero remains unsubmitted and silent.
- [x] Reset SOO GUDBIYAY and LAGA JARAY to zero on each new Mogadishu accounting day.
- [x] Fit all six reconciliation columns and complete branch names on phone screens.
- [x] Auto-save Admin Guud's SOO GUDBIYAY / LAGA JARAY edits, green 'Kaydi Xisaabta 💾' button with confirmation, and a day selector (Shalay | Maanta | Taariikh Kale) in the table header (10 Dec 2026).
- [x] Branch-level privacy: each branch sees only its own table row, status and ledger; company totals for admins only (10 Dec 2026)
## SLSH cash ledger + AI Screenshot Reader (requested 11 Dec 2026)
- [x] Separate SLSH ledger: Withdrawal Money (number editable in Dejinta) central account and per-branch SLSH balances, no conversion.
- [x] Upload screenshot → AI extraction → editable SLSH review list → atomic Confirm & Save (debit branches, credit central).
- [x] Owner confirmed employee own-branch-only screenshot review and saving; opening balances remain 0 and unknown names require Admin matching.
- [x] Add staff screenshot reader in Xisaabta, enforce branch-scoped atomic SLSH posting and verify UI, privacy and tests.

## Central withdrawal setting (11 Dec 2026)
- [x] Save default +252672019612, add Admin setting, dynamically label new SLSH credits, and verify saving and permissions.

## Dashboard visual upgrade
- [x] Verify employee section order on phone and desktop with sample data: daily sheet first, three-column tabs below, Withdrawal Money at the bottom; all three tabs open and dark mode remains intact.
- [x] Verify employee Dirista Xisaabta stays visible after submission while preserving the one-report-per-day lock; phone/desktop sample checks and 143 tests pass. Owner asked to keep this layout.
- [x] Verify compact three-column employee navigation and dark daily summary on phone/desktop with sample data, including positive/negative differences and all tabs; preserve header, balance banner and Withdrawal Money card. Existing 143 tests pass.
- [x] Add mandatory installed-app update screen and safe cleanup; tests cover open/focus/60-second checks, initial installs, dismissal prevention and retry. Live detection across published releases remains unverified.
- [x] Add shared saved Sun/Moon theme switching to both headers; persistence tests pass and Admin dark cards, table, dialog and navigation verified on mobile/desktop. Employee signed-in screen not exercised.
- [x] Theme Admin and employee tabs, attendance and screenshot actions; verify mobile and desktop active states (employee visual fixture).

## XISAABTA SHIRKADA (requested 12 Dec 2026)
- [x] Private Admin Guud-only notes/records tab (title, text, custom fields; create, edit, delete) saved to the database; verify access and persistence.

## Admin navigation layout (13 Dec 2026)
- [x] Split navigation into four pastel top cards and a fixed emerald-active bottom bar; Fariimaha defaults on load/reload; all eight destinations and chat clearance verified on mobile/desktop.
- [x] Apply and verify premium Admin emerald gradient, exact mint-gray background, white elevated cards and frosted emerald-pill navigation on desktop and phone; chat composer clears the bar.

## Shift enforcement and welcome message (13 Dec 2026)
- [x] Team assignment in Akoonnada, shift-start check-in lock, report countdown and deadline lock on the employee screen (employee screen checked with stand-in staff and a set clock; no real check-in made).
- [x] Editable welcome popup message in Dejinta (Admin Guud only) and popup text padding on phones (360px checked).
- [x] Lock stays until the whole team checks in (owner answer); one report per day confirmed.

## XISAABTA SHIRKADA lock (13 Dec 2026)
- [x] Password/PIN lock screen, first-time setup, change option, auto re-lock on tab switch; verified as Admin Guud on a phone size, test secret removed afterwards. No reset path for a forgotten secret yet.

## Shop activity presence
- [x] Store server-timed account activity with Main Admin-only reads; add 30-second foreground heartbeats and shared realtime updates.
- [x] Show account/shop status in Akoonnada and chats, verify 60-second expiry, UTC+3, privacy and mobile display.

## Staff files and company rules (17 Dec 2026)
- [x] Faylasha Shaqaalaha for Admin Guud and Maamulaha Shaqada: details, three private documents, Call/WhatsApp. Live Admin uploads/editing checked; temporary documents removed and test staff deactivated to retain attendance history.
- [x] Xeerarka Shirkadda: readable by all employees, managed by both admins, with last-updated times. Live Admin add/edit/reload/delete checked; employee and Manager views checked with sample role data, not real signed-in accounts.

## Rules visibility, ordering and private staff lock
- [x] Show employee rules prominently below app updates; verify read-only opening on phone and desktop with sample role data.
- [x] Order rules first-created first and give each rule its own distinct color.
- [x] Restrict staff files to Admin Guud with a private password/PIN lock, setup and change controls (the owner has since set a secret).
- [ ] Verify the staff lock's wrong-secret message and that Maamulaha Shaqada cannot open the files — needs the owner's secret or a Manager sign-in.

## Smart attendance, HR verification and dynamic permissions
- [x] A: Three shifts, editable grace/penalty, one-step multi-account clock-in, active timer, correction/waive, live on-shift list and monthly penalty deductions. Admin screens checked as Admin Guud; employee clock-in card checked with a temporary shop sign-in (no real clock-in made).
- [x] B: Four-section HR editor, employee document submission with pending lock, approve/return with note, full view and print/PDF. Employee banner and form checked; the Admin file screens sit behind the owner's secret and were not opened.
- [x] C: Database-backed section registry, Admin Guud permission matrix, per-account overrides, custom business sections (add/edit/hide/remove), live updates; Akoonnada level enforced on the server.
- [x] Individual permissions follow the shop account (owner answered "Akoonka meheradda").
- [ ] Owner to confirm on real phones: a real clock-in/clock-out, a real document submission and its approval, and the print/PDF export.

## Super-Admin check, polish and cash monitor (requested 27 Dec 2026)
- [x] Admin Guud checked at 360px: compact header (57px banner, shortcuts end at 207px), Meheradaha add/edit/hide/show/remove (a shop with history is refused), live monitor and 'Waan Diray 💸'. A brand-new shop no longer rings the low-balance alarm.
- [x] Aragti Keliya: Add/Edit/Delete/Send buttons greyed out and disabled (not exercised with a real view-only account).
- [x] Ansixi copies the approved details and files into the employee's official file (sits behind the owner's secret; not exercised).
- [x] Dalbo Hadhaa, 'Lacagtii Waa Soo Dhacday', three live balances, deposits: checked as a temporary shop account on a hidden test shop at 360px; test shop and rows removed.
- [x] Duplicate Reference ID blocker with red warning and 'Koobiyeey Jawaabta': checked with the owner's real ZAAD message.
- [ ] Owner to enter each shop's Mobcash ID and opening balances (pencil on each card in Muuqaalka Tooska ah), and to share a real eDahab message so its ID format can be confirmed.

## Akoonka Dhexe shared pool + MacroDroid auto-transfer (requested 27 Dec 2026)
- [x] Dejinta: 'MacroDroid Auto-USSD Webhooks', one address per shop, Admin Guud only (checked at 360px; an address from another site is refused).
- [x] Employee confirm triggers the shop's webhook; Admin 'Ka soo wada jar N-da Meheradood' collects every owed shop; owed balances and the shared pool total (collect button and the missing-webhook result checked as Admin Guud with a temporary hidden test shop; claim-once rule checked in the database).
- [ ] Owner to paste each shop's real MacroDroid Webhook URL in Dejinta and try one small real transfer — no real phone was called during the checks.


- [x] Deji Cashier-ka locked to Admin Guud, managment.io refresh screenshot proof (AI-read balance), low-balance status on the Admin grid (27 Dec 2026). Real multi-cashier sample read correctly on 27 Dec 2026; live saving awaits configured IDs.

## Uniform multi-cashier refresh review (27 Dec 2026)
- [x] Extract all non-Masteragent cashier IDs and balances; match only accessible saved branches.
- [x] Review before saving, protected confirmation, and increase/decrease history for parented and standalone cashiers.
- [x] Test matching and confirmation without altering real balances (real AI sample and browser unmatched review; matched confirmation and cancellation tested with mocks).

## Current requests
- [ ] Finish and verify the protected sms-balance-sync endpoint (secret, meherad, sender, message), the Dejinta card 'SMS Balance Sync (Toos u Aqriska ZAAD & eDahab)' with 'Koobi garee URL-ka', SLSH wallet display and the last-synced time on each Xisaabaadka card; leave MacroDroid Auto-USSD Webhooks unchanged.
- [x] Remove Galinka Subaxda from attendance settings, employee check-in and schedule calculations; preserve attendance history; move existing morning employees to Galinka Galabta (owner's answer).
