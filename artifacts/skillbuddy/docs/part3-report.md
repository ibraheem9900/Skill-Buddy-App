# Missing Components — Part 3 report

Date: 2026-11-28 · Scope: React Native app only (`artifacts/skillbuddy`). No web app, no Vercel config,
no backend code, nothing pushed or built.

## 1. Item table

| Item | Status | Files | Evidence |
|---|---|---|---|
| A. Client profile spec | **DONE** | `docs/specs/client-profile-view.md` | purpose, entry points, fields, proposed credibility + completed-job definitions, privacy, API contract, UI states, acceptance criteria, open questions |
| A. Client profile app side | **DONE-PENDING-BACKEND** | `app/job/[id]/client.tsx`, `components/ClientProfileCard.tsx`, `hooks/useJobClientProfile.ts`, `hooks/useClientReviews.ts` | paginated reviews (10/page, newest first) already implemented; card+screen hide on 404/403; endpoint is gap §17. Tests: `round6Part3` client-profile states (data / new client / 404) |
| B. Provider profile view | **DONE (verified, not reworked)** | `app/profile/payout.tsx`, `lib/iban.ts`, `components/MaskedCard.tsx`, `app/profile/performance.tsx`, `app/profile/safety.tsx`, `lib/sos.ts`, `app/profile/legal.tsx`, `contact-support.tsx`, `about.tsx` | IBAN mod-97 + masked display + edit confirmation; SOS confirmation → `tel:112` from one constant; performance tiles; legal/terms/contact/about present |
| C1. Feed filtered to registered skills | **DONE (verified)** | `hooks/useNearbyJobs.ts`, `lib/pilotAccess.ts` | approved+active `service_id`s only; no request for CLIENT or zero skills; `shouldRequestPilotFeed` unit-tested |
| C2. Earnings overview | **DONE-PENDING-BACKEND** | `app/profile/earnings.tsx`, `lib/payouts.ts`, `lib/tallinnWeek.ts` | pending card from `held_balance`; completed payouts + weekly schedule honestly "Not available yet"; five period figures kept; week navigator is now Monday–Sunday Europe/Tallinn |
| C3. Rating / badge tier / credibility | **DONE (verified)** | `components/ReputationCard.tsx` | `star_rating`, `badge_count`, `credibility_score`, "—"/"No rating yet" |
| C4. Suspension screen | **DONE** | `components/SuspensionGate.tsx`, `lib/suspension.ts`, `constants/suspension.ts` | non-dismissible full-screen block, BackHandler swallowed, no back/close, re-derived on launch + foreground, three actions; tests: 4.0 / 3.99 / no reviews / backend flag / client role unaffected |
| C5. Pilot wallet segments | **DONE-PENDING-BACKEND** | `app/profile/wallet.tsx`, `lib/walletCategories.ts`, `lib/payouts.ts` | Overview/Credits/Deductions/Refunds/Payouts; credits real (CANCELLATION_COMPENSATION), the other three honest; signed amounts in cents; pull-to-refresh, empty/unavailable/error states |
| C6. Client "Successful" history | **DONE** | `app/(tabs)/jobs.tsx`, `lib/jobHistory.ts` | `SUCCESSFUL_STATUSES = APPROVED, CLOSED`; four chips, default Successful; count line; Expired honest note; existing pagination untouched |
| C7. Client wallet segments | **DONE-PENDING-BACKEND** | `app/profile/wallet.tsx`, `lib/creditPoints.ts` | Points (EARNED/REDEEMED/REFUND), Dues and cross-job Instalments honest, Refunds real; 1 point = €0.10 caption from integer cents |
| C8. Pilot dashboard only for providers | **DONE** | `hooks/useProviderProfile.ts`, `lib/pilotAccess.ts`, `components/SuspensionGate.tsx` | role + profile + suspension gates; route list covers deep links; `pilotAccessFor` / `isPilotOnlyRoute` tested |
| Instalment schedule | **DONE-PENDING-BACKEND** | `lib/instalments.ts`, existing `features/payments/components/PayPlanSchedule.tsx` | integer-cent split with the remainder on the last row, tested; per-job schedule shown by the existing payment section; the wallet segment stays honest |

## 2. Quality gates actually run

| Gate | Result |
|---|---|
| `tsc -p tsconfig.json --noEmit` | **PASS**, exit 0 |
| `node scripts/run-lib-tests.cjs` | **PASS** — all **91** test files; new `round6Part3` **125/125** assertions |
| Translation parity | **PASS** — `translations` 2831 checks, locale sizes identical `en=de=et=lv=lt=3091` |
| Android bundle (`expo export --platform android`) | **PASS**, exit 0 — Metro bundled the whole app, one Hermes bundle (8.5 MB), `Exported: dist` |
| `expo-doctor` | **16/21**, 5 failed — all pre-existing and none caused by this round: the app.json/app.config heuristic (false positive), duplicate `react` from the pnpm workspace root, two checks that CRASH inside doctor itself (native support packages, vector-icons), and the 12 SDK-57 patch mismatches. No dependency was added in Part 3. |
| Lint | **not run**: the repo has no ESLint config or dependency; adding one is out of scope |

## 3. What is NOT verified

- **No device or emulator**: the suspension screen, wallet segments, history chips, earnings cards and
  every layout/dark-mode detail are **not visually tested**. §15–§20 of `docs/device-test-checklist.md`
  is the list to run.
- No live write calls and no authenticated live reads with real credentials; every endpoint was audited
  from `openapi.json` and the app's own types.
- The suspension screen is verified by unit-tested rules + code review of the gate, not by pressing
  hardware back on a phone.

## 4. Decisions needed from the boss

1. **Minimum reviews** before a rating below 4.0 suspends a pilot (implemented: `MIN_REVIEWS_FOR_SUSPENSION = 1`,
   i.e. one bad review can suspend — marked "needs boss confirmation" in `constants/suspension.ts`).
2. **May a suspended pilot use the client role?** Implemented: **yes** ("Switch to Client").
3. **Recovery/appeal**: the screen offers only Contact support; the recovery copy is a placeholder
   (`susp_recovery_placeholder`) until Legal writes it.
4. **Definition of a successful task**: implemented as **Approved + Closed** per the document; the live
   enum also has `COMPLETED` and `AUTO_APPROVED`, which are *not* counted.
5. **Weekly payout day and cutoff**: unknown — the app shows "Not available yet" rather than assuming a
   weekday.
6. **Client credibility**: a proposal only (`docs/specs/client-profile-view.md` §4); needs a decision on
   number vs band, minimum jobs, and weights.
7. **€5 vs €10 compensation and the pilot share**: the wallet displays the backend amount; the tier and
   share semantics are backend gaps §13.

## 5. Remaining / next round

- Backend: `docs/backend-handover-all.md` §12–§18 (suspension + 403s, wallet types, payouts + schedule,
  credit-point euro value/job link, dues + instalment list, client-profile endpoint, jobs `total`).
  Copy-paste message for Zeyshan is at the end of §18.
- Company inputs: legal texts, support contacts, KYC/biometric consent, `EMERGENCY_NUMBER`, suspension
  recovery wording, credibility definition, payout calendar.
- Deferred (unchanged): captcha, Google/Apple sign-in, automatic liveness (`docs/part2-readiness.md`).

## 6. Git

Local branch `feature/part3-20261128`, logical commits listed in the final chat message. **Nothing was
pushed, built, published or deployed.**
