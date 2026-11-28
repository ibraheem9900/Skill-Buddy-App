# Missing Components — Part 2 report

Date: 2026-11-26 · Scope: React Native app only (`artifacts/skillbuddy`). No web app files touched.

## 1. Project setup (as found)

| Concern | What the app uses |
|---|---|
| Runtime | Expo SDK 57, **managed** workflow, New Architecture, expo-router (file routes, `(tabs)` group) |
| Navigation | expo-router + `expo-router/js-top-tabs` / native tabs; custom `TabPagerBar`; no React Navigation stacks declared by hand |
| Data layer | **No React Query.** Hand-written hooks (`useJobList`, `useNearbyJobs`, `useWallet`, …) over one shared axios instance (`services/api.ts`) that attaches the Bearer token and silently refreshes once on 401 |
| i18n | `context/LanguageContext` + `context/translations/{en,de,et,lv,lt}.ts`; `t(key, params)`, `tCat` |
| Bottom sheets | No sheet library; `Modal` with `animationType="fade"` (e.g. `ReputationCard`, `JobsSortSheet`) |
| Currency | `€` + `toFixed(2)` (EUR) in `lib/money`, wallet, payments; amounts arrive as decimal **strings** |
| Release | EAS Update + store builds; channels `preview` / `production`, runtime version `1.0.4`; the Profile build-info footer shows version/update id/channel |
| Tests | dependency-free harness `scripts/run-lib-tests.cjs` (tsc + plain node), 88 test files before this task |

## 2. Swagger endpoints used (api.skillbuddy.zeyshan.com)

| Item | Endpoint / field |
|---|---|
| 1, 8 | `GET /api/v1/providers/profile` (404 = not a pilot), `GET /api/v1/providers/me/skills` (`is_verified`, `is_active`, `service_id`), `GET /api/v1/providers/me/nearby-jobs?service_id=…` (repeatable; `radius_km`, `limit`) |
| 2 | `GET /api/v1/wallet/provider` → `wallet.balance`, `available_balance`, `held_balance`; transactions `ESCROW_RELEASE`, `CANCELLATION_COMPENSATION`, `ADJUSTMENT` |
| 3 | `GET /api/v1/providers/profile` → `star_rating`, `total_reviews`, `badge_count`, `credibility_score`, `total_jobs_completed` |
| 4/5 | `GET /api/v1/jobs/{id}/cancellation-quote` (`charge_type`, `amount`, `held_amount`, `refund_amount`, `amount_due`, `requires_acknowledgement`), `POST /api/v1/jobs/{id}/cancel` (`acknowledge_fee`) |
| 6 | `GET /api/v1/jobs?status=…&limit=&offset=` — **one** status per call; `JobStatus` enum (21 values) |
| 7 | `GET /api/v1/jobs/{id}/payment-options` → `options[]` (`method` PAY_NOW/PAY_LATER/INSTALLMENTS/CREDIT_POINTS, `available`, `message`, `due_days`, `number_of_installments`, `amount_per_installment`); `POST /jobs/{id}/installments/pay` |

## 3. Per item

1. **Feed filtered by approved skills — IMPLEMENTED (server-side request).** The feed now reads the pilot's skills and sends the **approved + active** `service_id`s to `nearby-jobs`. If the pilot has no approved skill the screen shows “Add your skills to start seeing jobs” with a link to Professional Info instead of a list. No local filtering is used for security. The live operation's own description says it returns “their active skills first, **then all others**”, so without this parameter the endpoint is *not* skill-scoped — reported as a gap below. (Unchanged: the optional “Only my skills” display chip.)
2. **Earnings overview — PARTIAL (honest).** Tapping **Weekly Payout** (`Profile → Earnings → Earnings overview`) opens `app/profile/earnings.tsx`: real wallet total, available, on-hold, and the real transaction list (escrow releases, cancellation-fee credits, adjustments). The five requested period figures (total earnings, penalties, refunds, platform commission, VAT) render as **“Not available yet”** because no aggregate endpoint exists; no numbers are invented. VAT footnote is shown. Formula question reported in §6.
3. **Rating, badges, credibility — ALREADY COMPLETE (verified).** `components/ReputationCard.tsx` under the stats card shows star rating + review count, badge count/tier and credibility %, from `/providers/profile`. A new pilot gets “No rating yet” and “—” rather than 0.0/4.0; no Retry card.
4/5. **Cancellation fee notice — IMPLEMENTED.** `lib/cancellationFee.ts` holds the two thresholds **once** (hours, cents) and is unit-tested with an injectable “now”. The Cancel screen shows a prominent notice above the reason list, the confirm dialog states the amount, the CTA becomes “Cancel and pay €10.00”, the reason stays required and `acknowledge_fee:true` is sent. The **backend quote is preferred** (`/cancellation-quote`); the local table is labelled “Estimated from the time left…” and is only used when the quote cannot be read. After success the alert reports the charge when `cancellation_fee_charged` is true.
6. **Client job history — IMPLEMENTED with a documented pagination limit.** Client Jobs now has **Active | History** chips. History reads the nine finished `JobStatus` values (`COMPLETED`, `APPROVED`, `AUTO_APPROVED`, `CLOSED`, `CANCELLED`, `CANCELLED_BY_CLIENT`, `CANCELLED_BY_PROVIDER`, `DISPUTED_BY_CLIENT`, `DISPUTED_BY_PROVIDER`), merges/dedupes newest-first, pull-to-refresh, refetch on focus; rows reuse `JobCard` and open the existing detail. Empty = “No past jobs yet”. Because the API accepts only one status and has no history endpoint, only the **first page per status** is loaded; an unknown status is never guessed.
7. **Payment plans — IMPLEMENTED (payment screen) / PARTIAL (wallet).** `components/PaymentPlans.tsx` + `hooks/usePaymentOptions.ts` render Upfront / Pay Later / Instalments from `payment-options`, disabled with the backend's own `message` and the instalment schedule/date preview. `PaymentScreen` uses them for a numeric job id; the demo route keeps its fixtures. The client Wallet has a “Payments / Instalments” card explaining that plans are chosen per job; a cross-job **upcoming dues** list has no endpoint → “not available yet” + gap.
8. **Available Jobs = registered pilots only — IMPLEMENTED (app) + gap for backend enforcement.** The feed guards on `/providers/profile`: a 404 stops before any feed request and shows the existing locked state. The Profile role switch opens `/profile/create-provider` when the account has no pilot profile. Logout/account switch already clears nearby/wallet/provider caches through `lib/sessionReset`. A client-only token calling the feed is **not** proven to 403 — must be checked with real accounts (gap).

## 4. Verification actually run

* `tsc --noEmit -p tsconfig.json` — see final chat message (result).
* `node scripts/run-lib-tests.cjs` — see final chat message; new `round4Part2.test.ts` covers +30h/+24h/+23h59m/+12h/+11h59m/+1h/started, quote-vs-estimate priority, plan mapping/schedule, history merge, approved-skill selection.
* **Not done:** no device/emulator available, so no screenshots or real-device checks; the app was not opened. Two Pilots with different skills / client-only accounts could not be tested against the live API (credentials not provided). No publish was performed.

## 5. BACKEND GAPS (proposed contracts)

1. **Item 1 — skill-scoped feed (security).** `GET /providers/me/nearby-jobs` without `service_id` returns non-matching jobs (“active skills first, then all others”). Proposed: make skill scoping default and reject/ignore `service_id` outside the pilot's approved skills. Repro: pilot approved only for service 5, call without params → jobs with other `service_id`s are returned. The app now sends `service_id`, but the server must not trust the client.
2. **Item 8 — role enforcement.** Confirm `GET /providers/me/nearby-jobs` and `POST /jobs/{id}/bids` return **403** for a client-only token. If they return data, that is a security defect; app handles 403 by returning to Client mode.
3. **Item 2 — earnings overview.** Proposed `GET /providers/me/earnings?period=week&week_start=YYYY-MM-DD` →
   `{ period:{start,end}, total_earnings, penalty_deductions, refund_total, platform_commission, vat_total, net_payout?, cancellation_credits, refunds:[{id,date,job_id,amount,reason}], penalties:[{id,date,reason,amount}], payouts:[{week_start,week_end,status,amount}] }`. All decimal strings; `net_payout` only if the backend computes it.
4. **Item 3 — `me` provider profile**: already available (`/providers/profile`); optional additions: `next_badge_jobs_remaining`, `suspension` state.
5. **Items 4/5 — fee tiers.** The quote endpoint returns one amount (currently CANCELLATION_FEE). Add `tier` and `hours_until_start` to `CancellationQuoteResponse`, and make the €5 (<24h) / €10 (<12h) rule server-side; also state what the pilot receives in the €10 tier (doc promises €5).
6. **Item 6 — history list.** `GET /api/v1/jobs` accepts a single `status`. Proposed `status` as a repeatable query (`?status=CLOSED&status=CANCELLED…`) or `history=true` with normal `limit/offset` + `total`, newest first.
7. **Item 7 — dues/eligibility across jobs.** Per-job options exist; add `GET /clients/me/payment-plans` returning eligibility (thresholds, per-plan `available`+`reason`) and `GET /clients/me/dues` returning `{due_date, amount, job_id, instalment_no, status}` for the wallet. Thresholds must stay admin-configurable (no 20/€100 in the app).
8. **Item 1 data:** `NearbyJobResponse.matches_skill` exists but is computed from active skills; expose `approved_skill_match` so the UI never implies a pending skill is biddable.

## 6. Differences vs Dev Modules v1.0 / questions for the owner

* **4B free-cancellation window:** doc says free within 3 hours of posting; this task's rule (24h/12h tiers) **replaces** it → implemented per the task.
* **Pre-assignment cancels:** doc says free before a pilot is assigned. The screen shows the notice whenever the quote (or estimate) says a fee applies; the backend remains the authority. **Confirm** that a pre-assignment cancel returns `charge_type: NONE` (then no notice shows).
* **Item 1 “matching registered skills”**: I used *approved + active* skills because the doc says changes need admin approval.
* **Item 2 formula:** doc example €30 → before VAT 24.19, VAT 5.81, fee −0.99, commission 5% −1.50, payout 27.60 is arithmetically inconsistent (30 − 0.99 − 1.50 = 27.51; 5% of 24.19 = 1.21). **Ask backend for the exact base and rounding**; the app only displays backend values.
* **Item 6 statuses:** the doc lists “Expired”; the live enum has no EXPIRED, so it is not included.
* **Item 7 placement:** doc says the plan is chosen “at the time of job placement”, but the Post-Job wizard has no payment step and the app's payment screen (post-accept) is currently fixture-driven. Implemented display in the payment screen + wallet; **ask where selection should live**.
* **Item 6 “Profile not found”** is treated as an empty history (no error card), per the “no data ≠ error” rule.

## 7. Assumptions

* “Time left” uses `job.scheduled_at` (the job's scheduled start). For multi-day jobs this is the first Day's start because the cancel screen loads `JobResponse`, which exposes only `scheduled_at`.
* The quote is fetched once per cancel-screen open; the backend decides the final charge.
* History pagination stops at one page per finished status (documented gap) rather than paging nine lists.

## 8. Files

Created: `lib/cancellationFee.ts`, `lib/paymentPlans.ts`, `lib/jobHistory.ts`, `hooks/useJobHistory.ts`, `hooks/usePaymentOptions.ts`, `components/PaymentPlans.tsx`, `app/profile/earnings.tsx`, `lib/__tests__/round4Part2.test.ts`, this doc.

Modified: `lib/nearbyJobs.ts`, `lib/jobCancel.ts`, `hooks/useCancelJob.ts`, `hooks/useNearbyJobs.ts`, `hooks/useWallet.ts`, `services/api.ts`, `types/index.ts`, `app/job/[id]/cancel.tsx`, `app/(tabs)/jobs.tsx`, `app/(tabs)/profile.tsx`, `app/profile/wallet.tsx`, `components/NearbyJobsFeed.tsx`, `features/payments/screens/PaymentScreen.tsx`, `context/translations/{en,de,et,lv,lt}.ts` (47 keys each), `lib/__tests__/tsconfig.json`, `scripts/run-lib-tests.cjs`.

## 9. Release

Not published. Part 1 added the native `expo-camera` module (not in any installed binary), so an OTA from this tree would ship camera screens that need a new store build. Recommendation: build a new APK from this commit (Part 1 + Part 2), test on devices, then publish to the **preview** channel and promote only after the checklist is signed off.
