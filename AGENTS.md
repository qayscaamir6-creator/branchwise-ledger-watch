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
- Message rows are insert-only and only the Admin may insert them (RLS, server function and messages.ts all enforce it); ledger-entry and entry-edit alerts come from database triggers so direct writes still notify the Admin.
- Receipts live in the private receipts bucket under the admin folder (only the Admin uploads); serve them only through short-lived signed URLs issued after an RLS-checked read of the message.
- One realtime channel in useMessaging (internal_messages inserts, all accounting_entries changes, branches updates) drives message alerts and ledger refreshes; do not add separate ledger subscriptions.
- Balance alerts are decided in the database (refresh_branch_balance_state, fired by entry insert/delete and target edits) and stored as system messages; the UI only reacts to them and colours cards with balanceStatus from format.ts.
- Never hard-code the branch count in UI text; read it from the branch list, since the owner changes it.
- Every assigned branch account may read all branches and all ledger entries (shared live visibility); writes stay branch-scoped: UPDATE is column-granted to entry_date, income, expense, notes and RLS limits it to the entry's own branch.
- The single income amount is the entry total; category_amounts is deprecated and must stay unused.
- Admin voice messages live in the private voice-notes bucket under the admin folder and play only through short-lived signed URLs issued after an RLS-checked read of the message (same pattern as receipts).
- Read receipts (message_reads, one row per message and branch) are written only by the mark_messages_read / mark_voice_played database functions so times are server-set and a branch can mark only Admin messages addressed to it; their realtime events share the useMessaging channel.
- Sign-in is by username through the public signInWithUsername server function (src/lib/auth.functions.ts): it resolves the name to <username>@suldaan.local, the Admin account(s) for "admin", or the accounts assigned to the branch with that name, signs in server-side and returns only session tokens, so account emails never reach anonymous clients.
- A branch's username is derived from its name by account-rules.ts (usernameFromBranchName); branch creation and rename must pass validateBranchUsername so usernames stay unique and never equal "admin".
- Branch accent colours are tokens --branch-N in src/styles.css, picked by branch_number through src/lib/branch-colors.ts (never by name, since names are editable); chat colours (navy, gold, chat-wallpaper) are tokens there too.
- Key branch-welcome dismissal by the auth session_id in browser storage, not user ID or access token, so reloads/token refreshes do not repeat it and each new login does.
- Alarm sound state (ringing) lives only in src/lib/siren.ts and is read through useSiren; the alarm has no mute or pre-emptive off switch, and the turn-off button (Admin view only) changes sound only, never the visual warnings.
- Attendance rows (attendance_records, one per staff member per shift per work day in Africa/Mogadishu time) are written only by the staff_check_in / staff_check_out / set_attendance_excused database functions so times and lateness are server-decided; staff_members is Admin-managed (deactivate, never delete, to keep history); the late penalty and monthly maths live in browser-safe src/lib/attendance.ts, and attendance/staff realtime shares the useMessaging channel.
- Attendance deadline comparisons use attendance_shift_timing in the database with exact timestamps and no grace period; isolated SQL regression cases protect deadline and overnight boundaries.
- Main Admin = main_admin + admin roles; Second Admin = admin only, so admin policies cover both and only Main-Admin-only actions check main_admin; username "admin" resolves to main_admin only.
- Actor tags come from the database (admin_label): admin_audit_log is written only by triggers and service-role log_admin_action, and a trigger overwrites internal_messages.sender_label, so callers cannot pick their tag.
