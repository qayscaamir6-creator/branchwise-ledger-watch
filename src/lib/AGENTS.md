# src/lib rules

- Phone push goes through dispatchPendingPushes (src/lib/push.server.ts) with the database claim (claim_pending_push_messages) so each message is pushed once; who is notified and what it opens is decided by pushPayloadFor in browser-safe src/lib/push.ts, reusing the messages.ts routing rules.
- Web Push crypto is hand-rolled on Web Crypto + @noble/curves (src/lib/web-push.server.ts) because the Worker runtime cannot run the Node web-push package; the VAPID key pair is derived from the VAPID_PRIVATE_KEY secret, never stored in code.
- public/push-sw.js is a notification-only worker on scope /push/, separate from the offline /sw.js and its preview guards; push_subscriptions is service-role only and a device row follows whichever account is signed in on it.
