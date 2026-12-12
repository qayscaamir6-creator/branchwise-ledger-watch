# src/lib rules

- Manual app updates use updateApplication: check only /sw.js, clear navigation runtime caches and reload, preserving auth storage and the separate push worker so staff remain signed in and subscribed.

- Phone push goes through dispatchPendingPushes (src/lib/push.server.ts) with the database claim (claim_pending_push_messages) so each message is pushed once; who is notified and what it opens is decided by pushPayloadFor in browser-safe src/lib/push.ts, reusing the messages.ts routing rules.
- Web Push crypto is hand-rolled on Web Crypto + @noble/curves (src/lib/web-push.server.ts) because the Worker runtime cannot run the Node web-push package; the VAPID key pair is derived from the VAPID_PRIVATE_KEY secret, never stored in code.
- public/push-sw.js is a notification-only worker on scope /push/, separate from the offline /sw.js and its preview guards; push_subscriptions is service-role only and a device row follows whichever account is signed in on it.

- Daily reconciliation uses daily_closings (one branch/date, first own-branch insert or main_admin edits) and daily_reports (main_admin-set commission); a branch reads only its own rows, and shared reconciliation.ts rules keep the read-only table and first-submission form consistent.
- Current branch balance is the newest daily closing, falling back to the old ledger sum only until the first closing; refresh_branch_balance_state uses the same rule so visual warnings and pushed alerts agree.
- Daily closings and daily report realtime share useMessaging, never a second channel, so all screens refresh together.
- A transaction's work shift (daily_closings.shift, accounting_entries.shift) is set only by database triggers through active_work_shift (open attendance check-in at the branch, else the branch's shift hours), so senders cannot choose it; an Admin correction keeps the sender's shift.
- The per-day ledger footer (total, profit above base capital, remaining capital) comes from groupLedgerByDay / capitalSplit in reconciliation.ts, counted per branch against the closing's target snapshot, so Admin and branch views agree.
- Push covers kinds in PUSH_KINDS (message, transaction, balance_low); claim_pending_push_messages must list the same kinds. Transaction pushes go to Admins only, never to the account that entered the figure.
- Reconciliation auto-save (debounced, flushed on blur, hide and date change) runs only for main_admin, because a staff save locks the row; zero or invalid cells are never sent, and every save carries the date it was typed under.
- The SLSH cash ledger (slsh_withdrawal_batches, slsh_ledger_entries; branch_id NULL = central Withdrawal Money account) is single-currency and separate from the USD tables: never add conversion. Its only writer is save_slsh_withdrawal, which debits branches and credits the central account in one transaction; matching and validation rules live in browser-safe slsh.ts.
- Screenshot reading only extracts rows; staff receive only own-branch matched rows to preserve privacy. Confirmation uses slsh-ledger.server.ts and save_slsh_withdrawal, whose SQL enforces actor scope and atomic posting; future verified merchant handlers must reuse this service rather than write ledger lines directly.
- Central withdrawal numbers come from app_settings via current_withdrawal_account_number, never a code fallback; main_admin alone changes them. Database triggers snapshot the current number on each SLSH batch and label its central credit so historical destinations remain immutable.
- XISAABTA SHIRKADA (company_records: title, body, fields jsonb of {label, value}) is main_admin-only through RLS and canAccessCompanyRecords; it is deliberately not written to admin_audit_log or realtime, since the Second Admin reads those.
