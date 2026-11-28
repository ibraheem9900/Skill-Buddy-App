# Part 3 audit — what the live API offers and what Part 3 asked for

Date: 2026-11-28 · Source: `https://api.skillbuddy.zeyshan.com/openapi.json` (read-only GET,
178 501 bytes) + the current working tree of `artifacts/skillbuddy`.

## 1. Endpoints that exist (wallet / payout / earnings / credits / refund / cancellation / plans / profiles / history)

| Endpoint | Real schema | Used by |
|---|---|---|
| `GET /api/v1/wallet/credits` | `{ wallet: { id, client_id, balance:int }, transactions: [{ id, transaction_type, points:int, balance_after:int, reference_type, reference_id, description, created_at }] }` | client wallet (Points, Refunds) |
| `GET /api/v1/wallet/provider` | `{ wallet: { id, provider_id, balance:string, available_balance?:string\|null, held_balance?:string\|null }, transactions: [{ id, transaction_type, amount:string, balance_after:string, reference_type, reference_id, description, available_at, created_at }] }` | pilot wallet, earnings |
| `GET /api/v1/providers/profile` | `star_rating:number`, `total_reviews:int`, `badge_count:int`, `credibility_score:int`, `acceptance_rate:int`, `response_time_avg:int`, `is_active`, `is_available`, `current_status` … — **no suspension field** | reputation, suspension fallback |
| `GET /api/v1/providers/dashboard` | `user_id, total_jobs_completed, total_jobs_inprogress, is_available, is_active` | pilot dashboard |
| `GET /api/v1/clients/profile` | `total_bookings, total_completed_jobs, total_cancelled_jobs, total_active_jobs, total_reviews, star_rating, total_amount_spent` | client stats |
| `GET /api/v1/clients/dashboard` | `user_id, total_bookings, total_completed_jobs, total_active_jobs, total_amount_spent` | client dashboard |
| `GET /api/v1/clients/{client_id}/reviews?limit&offset` | paginated pilot reviews of a client | client-profile reviews (Part 1 screen) |
| `GET /api/v1/jobs?status=&limit=&offset=` | one status per call, bare array (no `total`) | history |
| `GET /api/v1/jobs/{job_id}/payment-options` | `{ invoice_id, job_id, amount, currency, options:[{ method, available, message, due_days, number_of_installments, amount_per_installment, required_points, client_balance }] }` | plans, instalment preview |
| `GET /api/v1/jobs/{job_id}/cancellation-quote` | `charge_type, amount, held_amount, refund_amount, amount_due, requires_acknowledgement` | cancel notice |

## 2. Real enum values (verbatim from the schema)

| Enum | Values |
|---|---|
| `ProviderWalletTransactionType` | `ESCROW_RELEASE`, `CANCELLATION_COMPENSATION`, `ADJUSTMENT` |
| `CreditTransactionType` | `EARNED`, `REDEEMED`, `REFUND`, `ADJUSTMENT` |
| `PaymentMethod` | `PAY_NOW`, `PAY_LATER`, `INSTALLMENTS`, `CREDIT_POINTS` |
| `PaymentStatus` | `PENDING`, `SUCCEEDED`, `FAILED`, `REFUNDED`, `PARTIALLY_REFUNDED` |
| `InvoiceStatus` | `UNPAID`, `PARTIALLY_PAID`, `PAID`, `OVERDUE`, `CANCELLED`, `REFUNDED` |
| `JobStatus` (21) | `DRAFT`, `OPEN`, `PAYMENT_PENDING`, `PROVIDER_ASSIGNED`, `IN_PROGRESS`, `DECLINED_BY_PROVIDER`, `DECLINED_BY_CLIENT`, `PAUSED_BY_CLIENT`, `PAUSED_BY_PROVIDER`, `BLOCKED`, `COMPLETED`, `APPROVED`, `AUTO_APPROVED`, `CLOSED`, `DISPUTED_BY_CLIENT`, `DISPUTED_BY_PROVIDER`, `REVISION_REQUESTED_BY_CLIENT`, `REVISION_REQUESTED_BY_PROVIDER`, `CANCELLED`, `CANCELLED_BY_CLIENT`, `CANCELLED_BY_PROVIDER` |

There is **no** `PENALTY`, `PAYOUT`, `COMMISSION` or `VAT` transaction type, **no** `EXPIRED` job status, **no**
payout object/list, **no** earnings aggregate, **no** dues/instalment schedule endpoint, **no**
client-public-profile endpoint and **no** suspension flag or field.

## 3. Per-item classification

| Item | Status | Evidence |
|---|---|---|
| **A. Client profile view** | **PARTIAL** | `app/job/[id]/client.tsx`, `components/ClientProfileCard.tsx`, `hooks/useJobClientProfile.ts`, `hooks/useClientReviews.ts` (limit/offset, 10/page via `useReviewsPage`) exist and hide on 404/403. Spec was missing → written as `docs/specs/client-profile-view.md`. The profile endpoint itself is a backend gap. |
| **B. Provider profile view** | **COMPLETE** | payout screen with IBAN mod-97 (`app/profile/payout.tsx`, `lib/iban.ts`); MaskedCard/`describeCard` used for cards; performance tiles (`app/profile/performance.tsx`); Safety & Help + SOS (`app/profile/safety.tsx`, `lib/sos.ts`, `EMERGENCY_NUMBER`); privacy (§7), terms, contact support, about all present. Verified, not reworked. |
| **C1. Feed filtered to registered skills** | **COMPLETE** | `hooks/useNearbyJobs.ts` sends approved+active `service_id`s only, no feed request for CLIENT role or zero skills; `lib/pilotAccess.shouldRequestPilotFeed` now encodes the same rule for tests. |
| **C2. Earnings overview (pending, completed payouts, schedule)** | **PARTIAL → DONE-PENDING-BACKEND** | Week navigator existed; the three cards were missing. Added from `wallet.held_balance` (pending) with honest "Not available yet" for completed payouts and the schedule. |
| **C3. Rating, badge tier, credibility** | **COMPLETE** | `components/ReputationCard.tsx` reads `star_rating`, `badge_count`, `credibility_score`, shows "—"/"No rating yet". |
| **C4. Suspension screen (< 4.0)** | **MISSING → DONE** | `components/SuspensionGate.tsx` was a pass-through stub with a `null` suspension date. Rebuilt as a non-dismissible screen; rule in `constants/suspension.ts` + `lib/suspension.ts`. |
| **C5. Pilot wallet (credits, deductions, refunds, payouts)** | **PARTIAL → DONE-PENDING-BACKEND** | `app/profile/wallet.tsx` was one flat list. Now five segments; credits real, deductions/refunds/payouts honest "Not available yet". |
| **C6. Client dashboard — successful tasks** | **PARTIAL → DONE** | History list existed with pagination; no "Successful" chip. Added with `SUCCESSFUL_STATUSES = APPROVED, CLOSED` in `lib/jobHistory.ts`. |
| **C7. Client wallet (points, dues, instalments, refunds)** | **PARTIAL → DONE-PENDING-BACKEND** | `credit-points.tsx` was a flat points list. Now four segments inside `app/profile/wallet.tsx`; points/refunds real, dues and cross-job instalments honest. |
| **C8. Pilot dashboard visible only to registered providers** | **COMPLETE** | `hooks/useProviderProfile` (`none` on 404), `lib/pilotAccess.pilotAccessFor`, feed guard; suspension gate added above the tabs. |

## 4. Mismatches worth reporting

1. The project document defines a **successful** task as *Approved + Closed*; the live enum also has
   `COMPLETED` and `AUTO_APPROVED`. Implemented exactly as documented; needs a boss decision.
2. The document asks for an **Expired** history chip; the enum has no `EXPIRED`. The chip exists and is
   always empty with an honest note.
3. The document promises a **€5** pilot share of the cancellation fee; the Part 1 contract and the
   current quote endpoint describe a single amount. The app never hardcodes €5/€10 — it shows what the
   wallet row says.
4. **"1 point = €0.10"** is not in the OpenAPI schema; it is used only as a supplementary caption and the
   backend value always wins.
