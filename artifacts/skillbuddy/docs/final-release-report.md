# Final release report — Parts 1 & 2 (2026-11-28)

Branch `release/parts-1-2-20261128`, HEAD `b4f9269`, pushed to
https://github.com/ibraheem9900/Skill-Buddy-App/tree/release/parts-1-2-20261128
Android build `f53b89af-834b-4fd2-a928-9a02732e8b41` (profile `preview`, APK).

## Phase 1 — items

| # | Item | Status | Files | Evidence |
|---|------|--------|-------|----------|
| 1 | Pilot form → 6-step stepper | DONE | `app/profile/create-provider.tsx`, `lib/joinPilot.ts`, `lib/skillSelection.ts` | tsc + source-scan test; submit flow unchanged (POST profile, 400/409 continues) |
| 2 | Primary / secondary skill | DONE-PENDING-BACKEND | `app/profile/create-provider.tsx`, `lib/skillSelection.ts`, `types/index.ts` | writes both rows via real skills API, demotes other PRIMARY locally; server uniqueness gap §3 |
| 3 | Documents-required banner | DONE-PENDING-BACKEND | `components/DocumentsGateBanner.tsx`, `hooks/useKycStatus.ts`, `app/job/post.tsx`, `app/job/[id]/bid.tsx` | banner renders only when verification-status really answered; endpoint 404 → hidden |
| 4 | Floating reminders overlay | DONE | `components/RemindersOverlay.tsx`, `hooks/useReminderJobs.ts`, `lib/reminders.ts`, `lib/reminderDismiss.ts`, `app/(tabs)/_layout.tsx` | priority payment > appointment > documents > welcome, one at a time, "+N more", dismissal persisted, anchored above the tab bar |
| 5 | Client public profile | DONE-PENDING-BACKEND | `components/ClientProfileCard.tsx`, `hooks/useJobClientProfile.ts`, `app/job/[id]/client.tsx`, `app/job/[id].tsx`, `app/job/[id]/bid.tsx` | card + screen hidden on 404/403/empty; no placeholder numbers |
| 6 | Masked card everywhere | DONE | `components/MaskedCard.tsx`, `lib/cardDisplay.ts`, `features/payments/*`, `services/paymentsService.ts` | single `describeCard`/`MaskedCard` path; no raw PAN display |
| 7 | Client history pagination | DONE | `lib/jobHistory.ts`, `hooks/useJobHistory.ts`, `app/(tabs)/jobs.tsx` | per-status offsets merged by date, dedupe, pull-to-refresh reset, loading/empty/error/end states |
| 8 | Earnings honesty | DONE | `lib/earnings.ts`, `app/profile/earnings.tsx` | only Σ ESCROW_RELEASE (+ cancellation credits) computed; penalties/refunds/commission/VAT stay "Not available yet"; week navigator kept |
| 9 | Cancellation notice | DONE | `app/job/[id]/cancel.tsx`, `lib/cancellationFee.ts` | notice before confirm + in popup; ≤12 h €10, ≤24 h €5; backend quote preferred; quoted NONE now shows an explicit "No cancellation fee" card |
| 10 | Skill-scoped feed safety | DONE | `hooks/useNearbyJobs.ts`, `lib/nearbyJobs.ts`, `components/NearbyJobsFeed.tsx` | CLIENT role never calls the feed (guard added), empty approved skills → locked state, 403/404 → locked state |
| 11 | Re-run check and fix findings | PARTIAL | — | the Freebuff review could not be re-run from here; the checks it used to flag were reproduced by hand: `tsc` (fixed 4 real errors incl. an i18n key type), full lib test suite, Android bundle. No ESLint config exists in the repo, so no lint pass was possible without adding tooling |
| 12 | ru: nothing added; en/de/et/lv/lt parity | DONE | `context/translations/*.ts` | 76 new keys in all five locales; `translations.test.js` passes |

## Phase 2 — quality gates

| Gate | Result |
|------|--------|
| `tsc -p tsconfig.json --noEmit` | **PASS**, exit 0 (after fixing 4 errors: i18n key union, earnings tx fields, test import path, console mock) |
| `node scripts/run-lib-tests.cjs` | **PASS**, all 90 test files (incl. `round5Release`, `translations`) |
| Translation parity | **PASS** (inside the suite) |
| Android bundle `expo export --platform android` | **PASS**, 2547 modules, 8.4 MB Hermes bytecode, exit 0 — this was missing in the previous rounds |
| `expo-doctor` | 17/21. Failures: (a) app.json/app.config.js heuristic — false positive, `app.config.js` spreads app.json and `expo config` resolves version 1.0.5 / runtimeVersion 1.0.5 / package `com.ibraheem1122.skillbuddy`; (b) duplicate `react` 19.2.3 vs hoisted 19.1.1 from the pnpm workspace root (pre-existing monorepo layout); (c) vector-icons check crashed inside `npm explain` (Windows exit 3221225477) — inconclusive, not a project finding; (d) 12 SDK-57 patch-version mismatches (pre-existing; deliberately not upgraded before this build) |
| Lint | **NOT RUN** — the repo has no ESLint config or dependency; `expo lint` would have to scaffold one, which is out of scope for this release |
| Capture-flow guard test | **PASS** (permit flow imports no image picker/document picker) |
| app.json config check | camera permission text present; `recordAudioAndroid: false` and `microphonePermission: false` so no RECORD_AUDIO; Maps plugin appended by `app.config.js` from env; package unchanged; no duplicate/unknown plugins |

## Not verified

- No device or emulator: camera (permit front/back, permission denied), 3-second face video, keyboard behaviour, safe-area insets, sheet animations and banner placement are **not visually tested**.
- No live write tests: POST/PATCH flows were exercised against mocks only; the LIVE API received GET requests only in this session.
- `docs/device-test-checklist.md` is the list to run on the installed APK.

## Git

- Branch: `release/parts-1-2-20261128` (created from `round16-wip` @ `a2a7c04`; `main` untouched).
- Commits: `fe627ff` docs · `2119be1` lib + tests · `5e20b8b` screens/components · `b4f9269` release config.
- Push: **succeeded** (`* [new branch]`, upstream set). Files changed: 229 across the four commits.
- Secrets scan: no private keys, tokens, keystores, service-account JSON or `.env` content committed; the only large file is `builds/skillbuddy-preview.apk` (>50 MB) which is gitignored; the Google Maps client key stays in EAS env vars, not in the repo.

## Android build

- Build: `f53b89af-834b-4fd2-a928-9a02732e8b41`
- URL: https://expo.dev/accounts/ibraheem1122/projects/skillbuddy/builds/f53b89af-834b-4fd2-a928-9a02732e8b41
- Profile `preview` (internal distribution, `buildType: apk`), channel `preview`
- App version `1.0.5`, versionCode `31`, runtimeVersion `1.0.5` (new — runtime 1.0.4 never receives this update)
- Built commit: `b4f926923285ebf429d723bc154ac8f9bf1cf9a5`
- Status: **FINISHED** (completed 2026-11-28 11:01 UTC, distribution `INTERNAL`)
- APK: https://expo.dev/artifacts/eas/ofW7-ls8GGz1T3KYIm4zeknHUuZzPsde0fPK6OPkWg8.apk (also linked from the build page)
- Install the APK, then run `docs/device-test-checklist.md`. Future OTA updates must target runtime `1.0.5`; runtime `1.0.4` installs must not receive them.

## Remaining work

**Backend** — `docs/backend-handover-all.md`, in priority order: (1) skill-scoped feed + 403 for client tokens, (2) verification status / private document upload / consent, (3) primary-skill uniqueness, (4) support tickets, (5) payout IBAN, (6) client profile, (7) weekly earnings aggregate + the commission/VAT rounding rule, (8) cancellation quote with tier and pilot share, (9) multi-status history with `total`, (10) cross-job dues, (11) on-time/cancellation metrics.

**Company input** — legal texts, support email/phone, KYC/biometric consent wording with DPIA and retention, `EMERGENCY_NUMBER` confirmation, cancellation-fee split, payout key custody.

**Deferred** — captcha, Google sign-in, Apple sign-in, automatic liveness (`docs/part2-readiness.md`).

**Technical follow-ups** — align the 12 SDK-57 patch versions, remove the duplicate `react` from the workspace root, and add an ESLint config if lint is to be a gate.
