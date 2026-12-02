# Part 5 — final status (2026-12-03)

- Branch `feature/part5-20261203` (local only), commits `c2058a8`, `a2427cb`, `f4b28e6`, docs commit; base `feature/part4-20261128`.
- `tsc -p tsconfig.json --noEmit` clean; `scripts/run-lib-tests.cjs` 95/95 files pass, both after the last edit.
- Built: real invoice/VAT breakdown from `GET /jobs/{id}/invoice` on Job Details; `lib/chatUi` (bubbles, receipts, timestamps, unread); `lib/arrivalWindow` (5-minute window).
- The mock payment flow is switched off (`PAYMENT_UI_ENABLED=false`): `/payment*` and `/job/pay-demo` show an honest unavailable state, and accepting a bid returns to Job Details' real `confirm-payment`.
- 23 new translation keys in en/de/et/lv/lt; parity test green. No dependency, native-config or lockfile change.
- Chat, calls, support, push, cards, receipts and payouts have no endpoint (audit in `docs/part5-audit.md`); voice, push and wallet SDKs are not installed.
- Nothing pushed, no OTA, no build; nothing visually tested (no device/emulator).
