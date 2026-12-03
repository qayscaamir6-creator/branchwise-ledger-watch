# Suldaan Smart Roadmap

- [x] Core 8-branch + 1 Admin auth, accounting ledger, voice note recording/playback, and WhatsApp Business alert + webhook inbox
- [x] Add per-branch `target_amount` (Xisaabta Laga Rabo) editable by Admin
- [x] Enforce Target Amount check on Send (client + server): block save/WhatsApp when below target, play loud siren alarm + show red deficit warning with shortfall amount
- [x] Add unit tests for target amount enforcement and shortfall calculation
- [ ] Link WhatsApp Business connector via `standard_connectors--connect`
- [ ] Commit all changes cleanly