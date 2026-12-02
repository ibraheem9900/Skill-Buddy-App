# Part 5 + Part 6 — final status (2026-12-03)

- Branch `feature/part6-20261203`, cut from `feature/part5-20261203` (which contains `7996384`); both pushed, never `main`.
- Checks after the last edit: `tsc -p tsconfig.json --noEmit` clean; `scripts/run-lib-tests.cjs` 96/96 files pass.
- Part 5 gap closed: Job Details shows the REAL `GET /jobs/{id}/payment-options` eligibility (Pay Now / Pay Later / Instalments, read-only, no pay button); the mock saved-card row in Settings is hidden while `PAYMENT_UI_ENABLED` is false.
- Part 6 built: `DISPUTED_BY_CLIENT` / `DISPUTED_BY_PROVIDER` now resolve to translated labels, tones and the job filter (they used to fall through to "Unknown"); `lib/denialLimit` enforces the max-2-denials rule from real Task feedback rows.
- Part 6 already real: Mark as Done with the irreversible confirmation, client and provider cancellation with reason + fee acknowledgement, reviews in both directions and provider-profile reviews.
- Part 6 not buildable here: approval/denial/extension/dispute CREATES (request bodies undocumented), notifications/push, ticket endpoints, moderation, rating averaging, suspension (backend/admin/native).
- No dependency, native-config or lockfile change; every new string in en/de/et/lv/lt (parity test green).
- Nothing visually tested (no device/emulator).
