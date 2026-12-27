<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Application rules
- Keep account roles in protected user_roles and branch assignments in profiles; database policies are the access boundary.
- Enforce submission targets in both the server function and an insert trigger; direct database requests must not bypass the rule.
- Keep currency, totals, and target arithmetic in shared browser-safe helpers so server and UI use identical calculations.
- Use private branch-scoped voice storage and short-lived signed playback URLs to prevent cross-branch access.
- Keep siren generation browser-only and stop audio on correction or unmount to avoid orphaned sound.
- Account password changes and deletion need server-side admin validation, failing closed on role-read errors, per account-rules.ts (canDeleteAccount, canEditAccount): never delete the caller or Main Admin; admin accounts only by the Main Admin; keep ledger history.
- Keep account validation in browser-safe account-rules helpers so account forms and privileged actions share validation rules.
- Built-in messaging replaces the external WhatsApp API: keep routing, unread and validation rules in browser-safe src/lib/messages.ts so UI and server agree.
- Messaging is two-way: all write in the shared room (is_broadcast); privately Admin↔branch only, never branch-to-branch (RLS, server function and messages.ts enforce it). Clients only insert rows; ledger alerts come from database triggers so direct writes still notify the Admin.
- Receipts (receipts bucket: admin/ or <branch id>/) and chat voice notes (voice-notes bucket: admin/ or <branch id>/chat/) are private; serve only short-lived signed URLs issued after an RLS-checked read of the message.
- One realtime channel in useMessaging (internal_messages inserts, all accounting_entries changes, branches updates) drives message alerts and ledger refreshes; do not add separate ledger subscriptions.
- Balance alerts are decided in the database (refresh_branch_balance_state, fired by entry insert/delete and target edits) and stored as system messages; the UI only reacts to them and colours cards with balanceStatus from format.ts.
- Never hard-code the branch count in UI text; read it from the branch list, since the owner changes it.
- Branch privacy: RLS limits a branch to its own branches row, entries and closings (daily_reports admin-only); branch_directory() gives names only for chat (ctx.chatBranches). Writes stay branch-scoped: UPDATE is column-granted to entry_date, income, expense, notes and RLS limits it to the entry's own branch.
- The single income amount is the entry total; category_amounts is deprecated and must stay unused.
- Read receipts are written only by mark_messages_read / mark_voice_played (server-set times): a branch read is a message_reads row (never for its own message), an Admin read stamps internal_messages.admin_read_at; realtime shares the useMessaging channel.
- Sign-in is by username through the public signInWithUsername server function (src/lib/auth.functions.ts): it resolves the name to <username>@suldaan.local, the Main Admin account for "admin" (a Second Admin signs in with its own username), or the accounts assigned to the branch with that name, signs in server-side and returns only session tokens, so account emails never reach anonymous clients.
- A branch's username is derived from its name by account-rules.ts (usernameFromBranchName); branch creation and rename must pass validateBranchUsername so usernames stay unique and never equal "admin".
- Branch accent colours are tokens --branch-N in src/styles.css, picked by branch_number through src/lib/branch-colors.ts (never by name, since names are editable); chat colours (navy, gold, chat-wallpaper) are tokens there too.
- Key branch-welcome dismissal by the auth session_id in browser storage, not user ID or access token, so reloads/token refreshes do not repeat it and each new login does.
- Alarm sound state (ringing) lives only in src/lib/siren.ts and is read through useSiren; the alarm has no mute or pre-emptive off switch, and the turn-off button (Admin view only) changes sound only, never the visual warnings.
- Attendance rows (attendance_records, one per staff member per shift per work day in Africa/Mogadishu time) are written only by the staff_check_in / staff_check_out / set_attendance_excused database functions so times and lateness are server-decided; staff_members is Admin-managed (deactivate, never delete, to keep history); the late penalty and monthly maths live in browser-safe src/lib/attendance.ts, and attendance/staff realtime shares the useMessaging channel.
- Attendance deadline comparisons use attendance_shift_timing in the database with exact timestamps and no grace period; isolated SQL regression cases protect deadline and overnight boundaries.
- Main Admin = main_admin + admin roles; Second Admin = admin only; username "admin" resolves to main_admin only.
- Actor tags come from the database (admin_label): only triggers and service-role log_admin_action write admin_audit_log, and a trigger overwrites internal_messages.sender_label.

- Reconciliation uses shared maths and save_reconciliation_rows; RLS and triggers lock staff submissions and limit numeric edits to main_admin to block bypasses.
- Keep Admin quick-access and bottom navigation within one Tabs root, with shared safe-area-aware bar height and content clearance; this preserves tab panels and prevents chat overlap.
- Scope premium Admin surface tokens and personal chat-bubble styling to `.admin-dashboard` so employee colors and financial alert identities remain unchanged.
- ThemeProvider owns the root dark class and localStorage preference; both headers use ThemeToggle so portal dialogs and navigation share one theme.
- Render the employee daily reconciliation as a scoped dark summary using the existing sheet rows and maths; retain the Admin table so presentation changes do not change accounting or editing permissions.

- Cash refresh confirms immutable reviews atomically: exact IDs, no Masteragents, employee scope, explained pending exclusions and stale-balance rejection prevent wrong updates.
