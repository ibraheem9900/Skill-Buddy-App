# Part 5 report — chat & call, booking confirmation, payments

Date: 2026-12-03 · Branch `feature/part5-20261203` · Base `feature/part4-20261128`
Local commits only: **nothing pushed, no OTA, no build**. Audit: `docs/part5-audit.md`.

All 33 items are judged in the audit. Only three areas were frontend-buildable
without a new endpoint or native module; the rest are hidden behind capability
flags and listed under "Remaining".

## Built and kept

| Area | Change | Commit |
|---|---|---|
| Invoice / VAT breakdown (27, 29) | New `lib/invoiceSummary.ts`, `hooks/useJobInvoice.ts`, `components/InvoiceBreakdown.tsx`; `InvoiceResponse` type + `authApi.getJobInvoice` (GET only). Rendered on Job Details for the job owner. Every figure is the server's own — no local VAT rate. 36 assertions | `c2058a8` |
| Mock payment flow stopped | `PAYMENT_UI_ENABLED` and `PAYMENT_MOCK_CONTROLS_ENABLED` are now false; the five `/payment*` routes and `/job/pay-demo` render `components/PaymentUnavailable.tsx`. Accepting a bid returns to Job Details, where the real `confirm-payment` action lives. The card gate on Post a Job no longer reads a mock card | `c2058a8` |
| Chat presentation rules (7, 8, 9, 12) | New `lib/chatUi.ts`: bubble side/tone/tail, direction from sender id, receipt mapping + own-message-only labels, clock/date labels, day separators, unread totals and badge caps. Thread screen renders bubbles through it. 43 assertions | `a2427cb` |
| Arrival window (31) | New `lib/arrivalWindow.ts`: absolute 5-minute deadline from the server's `arrived_at`, undecided on unreadable input, `mm:ss` label. Not rendered — the endpoint is 404. 38 assertions | `f4b28e6` |
| i18n | 23 new keys (invoice rows/status, payment-unavailable, chat receipts) in **all five** locales; parity test green | with the above |

## Reverted

Nothing. No item failed; no commit was rolled back.

## Quality gates (after the last edit)

- `tsc -p tsconfig.json --noEmit` → exit 0 (empty output)
- `node scripts/run-lib-tests.cjs` → exit 0, 95/95 test files pass
- Translation parity: all five dictionaries carry the 23 new keys
- No dependency, `app.json`, `eas.json`, lockfile or native-module change

## Remaining

**(a) Backend needed**
- Chat: threads list/create, messages send/list, read state, uploads, unread counts, retention field.
- Support: `POST/GET /support/tickets` (currently 404).
- Calls: session/push-to-talk metadata (still needs a native module).
- Push: device-token registration + job started/completed and payment notifications.
- Payments: `payment-methods` (saved cards), a confirmed intent flow, receipt/transaction lookup, a server payment deadline on the job, per-job provider payout, and an `arrived` endpoint.

**(b) Needs a new native build**
`expo-audio` (voice messages), `expo-notifications` (push), a Stripe/PSP native SDK
plus Apple Pay / Google Pay, and a WebRTC or calling module.

**(c) Decisions / legal / business**
Chat retention period; cancellation free window (24 h/12 h vs the demo's 1 h);
who bears the platform fee; escrow release timing; Pay Later / Instalments
thresholds as written policy (the backend currently decides); a PCI DSS payment
provider account and its onboarding.

Nothing was pushed or published, and nothing was visually tested (no device or
emulator was available).
