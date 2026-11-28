# Backend handover — everything the app is waiting for

Audience: **Zeyshan** (backend). Source of every gap: Part 1 audit, Part 2 report and
the later feedback rounds. Each gap lists **current behaviour → required behaviour →
contract → validation/security → tests → app feature blocked**.

Guiding rule for the app: every feature that depends on a missing endpoint stays
404-tolerant. It hides itself or shows an honest "not available yet". It never shows a
placeholder number as real data and never crashes.

Deploy order is at the end, followed by one copy-paste message for Zeyshan and the list
of decisions only the company can make.

---

## 1. SECURITY — skill-scoped job feed (P0, ship first)

**Current behaviour.** `GET /api/v1/jobs/feed` (a.k.a. nearby/available jobs) accepts an
optional list of `service_id`s. Without it the server sorts active skills first and then
returns **all other active jobs**. A client-only token can call the same endpoint and get
provider-shaped results. The app now guards its side (no feed request without approved
skills, no feed request for a CLIENT session), but the app is not a security boundary.

**Required behaviour.**
- The feed is **provider-only**. A token whose active role is `CLIENT` → `403`
  `{"detail": "Provider role required"}`.
- `service_id` list is **required** for the provider feed. Empty/absent → `422` (or
  `200` with `items: []` plus `reason: "no_skills"`). Never "all jobs".
- Only services that are **approved and active for this provider** are honoured. A
  `service_id` the provider is not approved for is ignored (not an error), so a stale
  client cannot widen the feed.
- Server-side filter is on the same `service_id` used by job creation, and jobs whose
  service is inactive/archived are excluded.

**Contract.**
```http
GET /api/v1/jobs/feed?service_id=3&service_id=7&lat=52.52&lng=13.40&radius_km=15&limit=20&offset=0
Authorization: Bearer <provider token>

200 {
  "items": [ { "id": "...", "status": "OPEN", "service_id": 3, "scheduled_at": "...",
               "expected_hours": 2.5, "address": {...}, "created_at": "..." } ],
  "total": 41,
  "limit": 20,
  "offset": 0
}
403 {"detail": "Provider role required"}
422 {"detail": "service_id is required"}
```

**Validation / security.** Role from the token, never from a query param. Ownership check
that each `service_id` belongs to the provider. No address beyond what the job already
exposes today.

**Tests expected.** client-only token → 403; provider with no approved skills → empty +
reason; two providers with different skills receive disjoint sets; a live job of an
unapproved service never appears; pagination (`limit`/`offset`, `total`).

**App feature blocked.** Available-jobs tab (locked state on 403/404 is already
implemented). Until this lands, the feed can leak jobs that do not match the pilot.

---

## 2. Verification status, documents, consent

**Current behaviour.** `GET /api/v1/users/verification-status?role=PROVIDER` does not
exist (404). The app therefore reports `fromServer: false` and hides the "documents
required" banner entirely. Document upload for permit/face exists only as a legacy
both-sides endpoint. There is no consent record endpoint.

**Required behaviour.**
- A single read endpoint returning the real status per document kind and an overall
  state, so the banner and the stepper can show truth.
- Uploads to **private** storage, files never publicly listable, access only through
  short-lived signed URLs bound to the owner (or an admin).
- A consent record written when the pilot accepts the terms during the application.

**Contract.**
```http
GET /api/v1/users/verification-status?role=PROVIDER
200 {
  "role": "PROVIDER",
  "overall": "PENDING",              // NONE | PENDING | APPROVED | REJECTED
  "documents": [
    { "kind": "RESIDENCE_PERMIT", "status": "PENDING",
      "uploaded_at": "2026-11-20T10:00:00Z", "reviewed_at": null,
      "rejection_reason": null },
    { "kind": "FACE_VIDEO", "status": "APPROVED", "uploaded_at": "...", "reviewed_at": "..." }
  ],
  "missing": ["RESIDENCE_PERMIT"]
}

POST /api/v1/users/documents        (multipart: kind, file[, side])
201 { "id": "...", "kind": "RESIDENCE_PERMIT", "status": "PENDING",
      "url": "https://…signed…", "expires_at": "..." }
400 wrong mime / too large; 409 duplicate pending document

POST /api/v1/users/consents
{ "kind": "TERMS_AND_PRIVACY", "version": "2026-11-01", "accepted": true }
201 { "id": "...", "accepted_at": "..." }
```

**Validation / security.** MIME sniffing (not the filename), size cap, one pending
document per kind, private bucket, signed URL TTL ≤ 15 min, no public URL in any list
response, admin review endpoint writes `reviewed_at` + `reviewer_id`.

**Tests expected.** Owner sees own documents only; another user's document id → 404;
signed URL expires; rejected document carries a reason; consent is append-only.

**App features blocked.** Documents banner on post-job and bid screens (currently
hidden), stepper document steps (show "Pending review" from local evidence only),
`markDocumentSubmitted` becomes server truth.

---

## 3. Primary / secondary skill flag

**Current behaviour.** `POST /api/v1/providers/me/skills` takes `{service_id}` and
defaults `skill_type` to `PRIMARY`. `PATCH` accepts `skill_type`,
`years_of_experience`, `is_active`. There is **no uniqueness rule**: several PRIMARY
rows can exist at once. The app demotes the others client-side, which is not durable
across devices.

**Required behaviour.** Enforce at most one `PRIMARY` skill per provider inside a
transaction, and expose an explicit ordering/priority field (or guarantee
`skill_type` semantics).

**Contract.**
```http
PATCH /api/v1/providers/me/skills/{id}
{ "skill_type": "PRIMARY" }

200 { "id": "...", "service_id": 3, "skill_type": "PRIMARY",
      "years_of_experience": 4, "is_verified": true, "is_active": true }

// when promoting to PRIMARY, the previously primary row is demoted in the same tx:
200 { "id": "...", "skill_type": "PRIMARY", "demoted": ["skill-id-old"] }

409 {"detail": "PRIMARY skill already exists"}   // only if demotion is refused
422 invalid skill_type
```

**Validation / security.** Provider scope from the token; `years_of_experience` 0–80;
soft delete (`is_active=false`) rather than hard delete when a job references the skill.

**Tests expected.** Two concurrent promotes leave exactly one PRIMARY; demotion is
visible on the next GET; a provider cannot patch another provider's skill (404).

**App feature blocked.** Pilot stepper skills step works today by writing both rows and
demoting locally; without the server rule another device can end up with two primaries.

---

## 4. Support tickets

**Current behaviour.** No endpoint. The Support screen shows contact details and the
legal pages only; the "open a ticket" path is absent.

**Required behaviour.** Create + list own tickets, with category, subject, body, optional
job reference and attachment ids; status transitions by support only.

**Contract.**
```http
POST /api/v1/support/tickets
{ "category": "PAYMENT", "subject": "...", "message": "...",
  "job_id": "…optional…", "attachments": ["asset-id"] }
201 { "id": "...", "status": "OPEN", "created_at": "..." }

GET /api/v1/support/tickets?limit=20&offset=0
200 { "items": [ { "id": "...", "subject": "...", "status": "OPEN",
                   "created_at": "...", "updated_at": "..." } ], "total": 3 }
```

**Validation / security.** Authenticated; a ticket is readable only by its author and
support; attachments owned by the author; rate limit per user (e.g. 5/hour) to stop
abuse; message length caps.

**Tests expected.** Author isolation (404 for a foreign ticket id), rate limit, status
transitions rejected from the client.

**App feature blocked.** Support entry in profile; today it opens mail/phone only.

---

## 5. Payout account (IBAN) with encrypted storage and masked output

**Current behaviour.** No payout-account endpoint. The app has no place to enter an IBAN
(the wallet screen is read-only).

**Required behaviour.** Store the IBAN encrypted at rest (KMS/envelope, never plaintext
logs), return only a masked form, allow replace but never read-back of the full value.

**Contract.**
```http
GET /api/v1/providers/me/payout-account
200 { "iban_masked": "DE89 **** **** **** 3000", "holder_name": "A. Beispiel",
      "status": "VERIFIED", "updated_at": "..." }
404 {"detail": "No payout account"}          // app shows the empty state

PUT /api/v1/providers/me/payout-account
{ "iban": "DE89370400440532013000", "holder_name": "A. Beispiel" }
200 { "iban_masked": "DE89 **** **** **** 3000", "status": "PENDING_VERIFICATION" }
422 invalid IBAN (checksum), invalid holder name
```

**Validation / security.** IBAN checksum validation server-side; encryption at rest;
`iban` never appears in responses, logs, analytics, error traces or admin list views;
audit row for each change; only the owner may read/write.

**Tests expected.** Full IBAN never in any response/log; checksum rejection; masked
output stable; two users cannot see each other's account.

**App feature blocked.** Payout settings screen (not built, because there is nowhere to
save to). This is legal/finance-sensitive: needs company sign-off too.

---

## 6. Client public profile (contract already in `docs/backend-patches/part1.md` §6)

**Current behaviour.** 404. `GET /jobs/{id}/client-profile` and the paginated reviews
endpoint are missing, so the app hides the "Client" card and the client-profile screen
entirely.

**Required behaviour.** For the **assigned pilot** (and only for a job where a bid was
placed), return a privacy-limited client profile and a paginated review list. Never the
client's full name, address, email or phone.

**Contract.**
```http
GET /api/v1/jobs/{job_id}/client-profile
200 {
  "client_id": "...",
  "first_name": "Anna",
  "last_initial": "B",
  "member_since": "2025-03-01",
  "rating_avg": 4.8,
  "rating_count": 12,
  "total_jobs": 19,
  "credibility": "HIGH",          // HIGH | MEDIUM | LOW | UNKNOWN
  "review_count": 12
}
403 not the assigned/participating pilot
404 job or profile not available

GET /api/v1/clients/{client_id}/reviews?limit=10&offset=0
200 { "items": [ { "id": "...", "rating": 5, "comment": "...",
                   "created_at": "...", "pilot_first_name": "T.", "service_id": 3 } ],
      "total": 12, "limit": 10, "offset": 0 }
```

**Validation / security.** Authorization is per job participation, not a global client
directory. No enumeration: a client id from another job must 404. `comment` may be empty.
Do not expose the client's average from a different role.

**Tests expected.** Assigned pilot 200; unrelated pilot 403; client-only token 403;
404 pass-through; review pagination and total; no PII leakage in the payload.

**App feature blocked.** Client card on job details/bid + client profile screen (built,
hidden until data exists).

---

## 7. Weekly earnings aggregate (and the arithmetic that must be decided)

**Current behaviour.** `GET /api/v1/wallet/provider` returns `balance` and a flat
`transactions[]` with `transaction_type ∈ {ESCROW_RELEASE, CANCELLATION_COMPENSATION,
ADJUSTMENT}`. There is no weekly aggregate, no penalty/refund/commission/VAT type, and no
payout history. The app therefore computes only two figures (sum of `ESCROW_RELEASE`,
sum of `CANCELLATION_COMPENSATION`) for the selected week and shows "Not available yet"
for penalties, refunds, commission and VAT. It does **not** derive percentages.

**Required behaviour.** One endpoint per week that returns the five figures **plus the
rows they came from**, and the payout list.

**Contract.**
```http
GET /api/v1/providers/me/earnings?week_start=2026-11-23
200 {
  "week_start": "2026-11-23", "week_end": "2026-11-30",
  "currency": "EUR",
  "total_earnings": "145.00",
  "penalty_deductions": "0.00",
  "refunds": "0.00",
  "platform_commission": "7.25",
  "vat": "1.38",
  "net_payout": "136.37",
  "rows": {
    "earnings": [...], "penalties": [...], "refunds": [...],
    "commission": [...], "vat": [...]
  },
  "payouts": [ { "id": "...", "amount": "136.37", "paid_at": "...", "status": "PAID" } ]
}
```

**The arithmetic is currently inconsistent — the backend must own the formula.**
The Dev Modules payout example is `30 − 0.99 − 1.50 = 27.51`, not `27.60`, and 5% of
24.19 is 1.21, not 1.50. So the rounding rule has to be written down and applied
server-side:
1. is commission computed on the gross job amount or on the amount after refunds;
2. is VAT computed on commission, on the job amount, or reverse-charged;
3. rounding per row then sum, or sum then round (must be one of them, documented);
4. which transaction types feed `penalty_deductions` and `refunds` (new enum values are
   needed: `PENALTY`, `REFUND`, `COMMISSION`, `VAT`).

**Validation / security.** Provider scope from the token; week boundaries in the
provider's timezone (state which); amounts as decimal strings with 2 dp; money never in
floats in the DB.

**Tests expected.** Empty week → zeros with an explicit `"empty": true`; a week with only
an escrow release; VAT/commission fixture from the documented formula; timezone edge at
Monday 00:00; no cross-provider rows.

**App feature blocked.** Earnings overview honesty (app-side done: only provable sums).

---

## 8. Cancellation quote with tier and `hours_until_start` (+ €10 pilot share)

**Current behaviour.** `GET /api/v1/jobs/{id}/cancellation-quote` is called but the app
must fall back to local constants (under 12 h = €10, under 24 h = €5, otherwise none)
when the endpoint 404s. The pilot's share of the fee is not exposed.

**Required behaviour.** The quote endpoint returns the tier, the hours until start, the
amount the client pays, the pilot's compensation share (€10 of a €10 fee, etc.) and
whether the job even has an assigned provider.

**Contract.**
```http
GET /api/v1/jobs/{job_id}/cancellation-quote
200 {
  "charge_type": "FEE",            // NONE | FEE
  "tier": "UNDER_12H",             // NONE | UNDER_24H | UNDER_12H
  "hours_until_start": 8.4,
  "amount": "10.00",
  "currency": "EUR",
  "pilot_compensation": "10.00",
  "assigned_provider": true
}
200 { "charge_type": "NONE", "tier": "NONE", "hours_until_start": 40,
      "amount": "0.00", "pilot_compensation": "0.00", "assigned_provider": false }
```

**Validation / security.** Only the job's client may ask; the amount is computed
server-side at confirm time (the quote is advisory, the confirm response is truth);
cancelling twice must not charge twice (idempotency key).

**Tests expected.** Boundary at exactly 12 h and 24 h; no-provider job never charges;
confirm response contains the charged amount; double confirm is idempotent.

**App feature blocked.** Cancel screen notice (app-side done with fallback constants and
"No cancellation fee" for `NONE`).

---

## 9. Multi-status job history list with `total`

**Current behaviour.** There is no multi-status filter, so the app merges several
single-status requests with per-status offsets and de-duplicates by date. It works but it
is N requests per page and ordering is only as stable as the server's per-status order.

**Required behaviour.** One endpoint with a status list, stable ordering and a total.

**Contract.**
```http
GET /api/v1/jobs?role=CLIENT&status=COMPLETED,APPROVED,CANCELLED&limit=20&offset=0&sort=scheduled_at:desc
200 { "items": [ { "id": "...", "status": "COMPLETED", "scheduled_at": "...",
                   "service_id": 3, "amount": "30.00" } ],
      "total": 57, "limit": 20, "offset": 0 }
```

**Validation / security.** Role scope from the token; unknown status → 422; stable
tie-breaker (`scheduled_at DESC, id DESC`) so offset pagination cannot duplicate rows.

**Tests expected.** No duplicates across pages while rows are inserted; `total`
consistent; unknown status rejected; client sees only own jobs.

**App feature blocked.** History pagination (app-side merge implemented and tested, but
it degrades with many statuses).

---

## 10. Cross-job client dues and plan eligibility

**Current behaviour.** `GET /payments/options?job_id=` exposes per-job plans
(`due_days`, upfront/pay-later/instalments). There is no cross-job dues list and no
eligibility endpoint, so the app shows the honest note "Upcoming dues across jobs are not
available from the API yet" and emits no cross-job reminder.

**Required behaviour.** A dues list and a plan-eligibility check, both per client.

**Contract.**
```http
GET /api/v1/payments/dues?limit=20&cursor=...
200 { "items": [ { "job_id": "...", "amount": "30.00", "due_date": "2026-12-01",
                   "status": "DUE", "plan": "PAY_LATER" } ], "next_cursor": null }

GET /api/v1/payments/eligibility?job_id=...&plan=INSTALMENTS
200 { "eligible": false, "reason": "INSUFFICIENT_HISTORY",
      "max_instalments": 0 }
```

**Validation / security.** Client scope from the token; amounts server-computed; no
enumeration of other clients' dues.

**Tests expected.** Only own dues; eligibility reason codes stable; overdue flag by
server date, not device date.

**App feature blocked.** Cross-job payment reminders and the plan selector's honest
disabled state.

---

## 11. Provider on-time and cancellation metrics

**Current behaviour.** The reputation card shows "—" with the footnote that the server
cannot compute on-time arrival and cancellation rate. There is no endpoint.

**Required behaviour.** Return the two rates plus the sample size, or `null` when the
sample is too small.

**Contract.**
```http
GET /api/v1/providers/me/metrics
200 { "on_time_rate": 0.94, "on_time_sample": 34,
      "cancellation_rate": 0.03, "cancellation_sample": 34,
      "updated_at": "2026-11-27T09:00:00Z" }
200 { "on_time_rate": null, "on_time_sample": 2,
      "cancellation_rate": null, "cancellation_sample": 2 }
```

**Validation / security.** Provider scope from the token; `null` (not 0) below a
documented minimum sample; rates 0..1 with 2 dp.

**Tests expected.** Small sample returns null; rates match a built fixture; no
cross-provider aggregation.

**App feature blocked.** Reputation card metrics (app shows "—" honestly).

---

## 12. Provider suspension status, enforced server-side (P0 for trust)

**Current behaviour.** `GET /providers/profile` has no suspension field at all (verified:
`is_active`, `star_rating`, `total_reviews`, `badge_count`, `credibility_score` — nothing about
suspension). The app therefore falls back to a local rule (≥1 review and rating < 4.0) and blocks the
pilot UI itself. Nothing stops a suspended pilot from calling the feed or bidding with a token.

**Required behaviour.**
- A suspension state on the provider profile (or `current_status.status = "SUSPENDED"`), plus the rule
  thresholds the backend actually uses.
- The feed (`GET /providers/me/nearby-jobs`) and bid creation (`POST /jobs/{id}/bids`) return **403**
  for a suspended provider.
- The suspension lifts automatically when the rating recovers or an admin reinstates the account.

**Contract.**
```http
GET /api/v1/providers/profile
200 { "is_suspended": true, "suspension_status": "ACTIVE",
      "suspended_until": "2026-12-26T00:00:00Z",
      "suspension_reason": "RATING_BELOW_MINIMUM",
      "suspension_rule": { "rating_threshold": 4.0, "min_reviews": 1 } }

GET /api/v1/providers/me/nearby-jobs  → 403 { "detail": "Provider suspended" }
POST /api/v1/jobs/{job_id}/bids       → 403 { "detail": "Provider suspended" }
```

**Validation/security.** The flag is server-owned; a client cannot clear it. The rating rule must be
computed from published reviews only (`ReviewStatus.PUBLISHED`). The app's local fallback stays as a
second line of defence until this ships.

**App feature.** The non-dismissible suspension screen (`components/SuspensionGate.tsx`),
the pilot-acces rules (`lib/pilotAccess.ts`) and the feed guard.

---

## 13. Wallet transaction categories for credits, penalties, refunds and payouts

**Current behaviour.** `ProviderWalletTransactionType` is exactly `ESCROW_RELEASE`,
`CANCELLATION_COMPENSATION`, `ADJUSTMENT`. The pilot wallet's Deductions, Refunds and Payouts tabs
therefore say "Not available yet", and the €5 vs €10 compensation amounts cannot be distinguished
because the amount is a single free number.

**Required behaviour.** Add the missing types (and keep the old ones working):
`PENALTY`, `REFUND`, `PAYOUT`, and optionally `COMMISSION` / `VAT` if those are ever booked to the pilot.
For cancellation money, expose the tier/amount semantics instead of a bare amount.

**Contract.**
```http
GET /api/v1/wallet/provider
200 { "wallet": { "balance": "47.50", "available_balance": "12.50", "held_balance": "35.00" },
      "transactions": [
        { "id": 1, "transaction_type": "CANCELLATION_COMPENSATION", "amount": "10.00",
          "reference_type": "JOB", "reference_id": 77,
          "metadata": { "tier": "UNDER_12H", "client_fee": "10.00", "pilot_share": "10.00" } },
        { "id": 2, "transaction_type": "PENALTY", "amount": "-5.00", "reference_type": "JOB", "reference_id": 78 },
        { "id": 3, "transaction_type": "PAYOUT", "amount": "-120.00",
          "metadata": { "week_start": "2026-11-23", "status": "PAID" } }
      ] }
```

**Validation/security.** `metadata.pilot_share` must be the amount actually credited (never a client
figure); penalties need a reason code; every payout row references one week.

**App feature.** Pilot wallet Credits/Deductions/Refunds/Payouts tabs
(`app/profile/wallet.tsx`, mapping in `lib/walletCategories.ts`).

---

## 14. Payouts list with status and the weekly schedule

**Current behaviour.** There is no payout object, no payout list, no `next_payout_date`, no cutoff. The
app's Completed payouts card and Payouts tab show "Not available yet" — deliberately, because it will
not invent a weekday or a cutoff.

**Required behaviour.** A payout list per provider with status and a schedule endpoint.

**Contract.**
```http
GET /api/v1/providers/me/payouts?limit=20&offset=0
200 { "items": [ { "id": "…", "week_start": "2026-11-23", "week_end": "2026-11-30",
                   "amount": "136.37", "status": "PAID", "paid_at": "2026-12-01T09:00:00Z" } ],
      "total": 4 }

GET /api/v1/providers/me/payout-schedule
200 { "next_payout_date": "2026-12-01", "cutoff": "2026-11-30T23:59:59+02:00",
      "timezone": "Europe/Tallinn", "cadence": "WEEKLY" }
```

**Validation/security.** Provider scope from the token; amounts as decimal strings; `status` from a real
enum (`PENDING | PAID | FAILED`); week boundaries in `Europe/Tallinn` (the app already groups that way).

**App feature.** `earnings.tsx` Completed payouts + Weekly schedule cards; wallet Payouts tab.

---

## 15. Client credit-points history: earned / redeemed / refunded-as-points

**Current behaviour.** `CreditTransactionType` is `EARNED | REDEEMED | REFUND | ADJUSTMENT` — the types
exist. What is missing is the **euro equivalent** of a point movement (the app shows 1 point = €0.10 as a
supplementary caption, not as a payment rule) and a **per-job link** for redemptions.

**Required behaviour.** Document the conversion and include `reference_type`/`reference_id` (job) on every
row, plus a `points_value_cents` field if the rate can change.

**Contract.**
```http
GET /api/v1/wallet/credits
200 { "wallet": { "id": 3, "client_id": 4, "balance": 120 },
      "transactions": [ { "id": 9, "transaction_type": "REDEEMED", "points": -50,
                         "balance_after": 120, "reference_type": "JOB", "reference_id": 91,
                         "points_value_cents": 500, "created_at": "…" } ] }
```

**Validation/security.** Points are integers; a redemption is never positive; the rate is server-owned.

**App feature.** Client wallet Points/Refunds segments (`lib/creditPoints.ts`).

---

## 16. Client dues and the instalment schedule (per job)

**Current behaviour.** `GET /jobs/{id}/payment-options` gives `due_days`, `number_of_installments` and
`amount_per_installment` for ONE job. There is no cross-job dues list and no per-instalment list with
dates/statuses, so the client wallet's Due payments and Instalments segments say "Not available yet".

**Required behaviour.**

**Contract.**
```http
GET /api/v1/wallet/client/dues?limit=20&offset=0
200 { "items": [ { "job_id": 91, "plan": "INSTALLMENTS", "due_date": "2026-12-01",
                   "amount": "10.00", "status": "UPCOMING", "instalment_no": 2, "of": 3 } ],
      "total": 2, "overdue_total": "0.00" }

GET /api/v1/jobs/{job_id}/instalments
200 { "items": [ { "number": 1, "due_date": "2026-11-01", "amount": "10.00", "status": "PAID" },
                  { "number": 2, "due_date": "2026-12-01", "amount": "10.00", "status": "UPCOMING" },
                  { "number": 3, "due_date": "2027-01-01", "amount": "10.00", "status": "UPCOMING" } ],
      "total_amount": "30.00" }
```

**Validation/security.** Client scope from the token; amounts server-computed in cents; the last
instalment carries the remainder; `status` from `PENDING | PAID | OVERDUE`; due dates in the client's
timezone (state which).

**App feature.** Client wallet Instalments/Due payments segments
(`lib/instalments.ts` already splits integer cents with the remainder on the last row).

---

## 17. Client public-profile endpoints (see `docs/specs/client-profile-view.md`)

**Current behaviour.** `GET /jobs/{id}/client-profile` does not exist; the card and screen stay hidden.
`GET /clients/{client_id}/reviews` exists but is scoped only by client id.

**Required behaviour.** Add the profile endpoint with per-job authorisation and scope the reviews list
the same way. Full contract, field list and privacy rules: `docs/specs/client-profile-view.md` §6.

**Validation/security.** Participation per job; `404` (not `403`) for a client id from another job;
never e-mail/phone/address/documents; `Cache-Control: private, no-store`.

**App feature.** `components/ClientProfileCard.tsx`, `app/job/[id]/client.tsx`.

---

## 18. Counts and totals for successful tasks

**Current behaviour.** `GET /api/v1/jobs` returns a bare array with no `total` and no amount per row, so
the history's summary line can only show a **count** of the merged rows on screen (the app never shows a
"total spent" it cannot prove).

**Required behaviour.** Return `{ items, total }` and, optionally, an aggregate for the successful
bucket.

**Contract.**
```http
GET /api/v1/jobs?role=CLIENT&status=APPROVED,CLOSED&limit=20&offset=0
200 { "items": [ … ], "total": 57, "totals": { "amount_paid": "1420.00" } }
```

**Validation/security.** Role scope from the token; unknown status → 422; stable tie-breaker
(`scheduled_at DESC, id DESC`).

**App feature.** History "Successful" chip and its count (`lib/jobHistory.ts`).

---

## Copy-paste message for Zeyshan — Part 3

> Hi Zeyshan, Part 3 of the app is done and the new backend items are in
> `docs/backend-handover-all.md` §12–§18, each with current behaviour, required behaviour, the exact
> JSON and the tests we expect. Please start with **§12**: expose a suspension state on
> `/providers/profile` (or `current_status = SUSPENDED`, with `suspended_until` and the rating rule) and
> return **403** from the job feed and bid creation for a suspended provider — today the app blocks the
> pilot UI itself and the API would still accept the call. Then **§13/§14**: add the wallet types
> `PENALTY`, `REFUND`, `PAYOUT` (plus the cancellation tier/`pilot_share` metadata, so we stop guessing
> between €5 and €10) and a `GET /providers/me/payouts` + `payout-schedule` so the Completed payouts and
> Weekly schedule cards stop saying "Not available yet". After that: **§16** client dues and a per-job
> instalment list (`number`, `due_date`, `amount`, `status`), **§17** the client-public-profile endpoint
> from `docs/specs/client-profile-view.md`, and **§18** `total` (+ optional amounts) on the jobs list so
> the history summary can show a total spent. Everything the app shows today is either a real row or an
> honest "Not available yet", so these can ship in any order. Thanks!

---

## Deploy order

1. **§1 skill-scoped feed + client 403** — security, ship alone, app already guards.
2. **§2 verification/documents/consent** — unblocks the banner and stepper truth.
3. **§3 primary/secondary skill** — small, unblocks cross-device correctness.
4. **§8 cancellation quote** — money already handled client-side; server truth first.
5. **§9 multi-status history** — removes N-requests-per-page.
6. **§7 earnings aggregate** — needs the rounding decision from the company first.
7. **§6 client profile**, **§4 support tickets**, **§10 dues/eligibility** — feature
   unlocks, no dependency between them.
8. **§5 payout account**, **§11 metrics** — sensitive/lower urgency.

Every step is additive: the app tolerates 404 on all of them, so the order can change if
something blocks.

---

## Copy-paste message for Zeyshan

> Hi Zeyshan, the mobile app for Parts 1–2 is finished and the full backend backlog is in
> `docs/backend-handover-all.md` (each item has current behaviour, required behaviour,
> request/response JSON, validation and the tests we expect). Please start with §1: make
> `GET /jobs/feed` provider-only (403 for a CLIENT token) and require an approved
> `service_id` list so it never falls back to "all jobs" — that is a security issue, the
> app already guards its side but the API must enforce it. Then §2 (verification-status +
> private document upload + consent) and §3 (one PRIMARY skill per provider, enforced in
> a transaction). §7 needs a written rounding rule first: the payout example
> `30 − 0.99 − 1.50 = 27.51` does not match `27.60`, and 5% of 24.19 is 1.21, not 1.50,
> so tell us which base and rounding the commission/VAT use. Everything else is additive
> and the current app build tolerates a 404 on every endpoint, so we can ship in the
> order listed at the end of the doc. Thanks!

---

## Needs company input (not backend work)

- **Legal texts**: Terms of Service, Privacy Policy and the cookie/analytics stance — the
  app links to placeholders today.
- **Support contact**: the real support email and phone number shown on the Support
  screen and in error states.
- **KYC/biometric consent wording**: what the face video is used for, retention period,
  who can view it, deletion on request — plus the DPIA and the lawful basis. Do not
  collect the face video before this exists in writing.
- **`EMERGENCY_NUMBER`**: confirm the number the SOS button dials per country
  (112 in the EU is assumed but must be confirmed, including any non-EU launch market).
- **Cancellation fee split**: confirm the pilot's €10 share and whether the fee is a
  credit or a cash transfer.
- **Commission/VAT formula**: the rounding rule referenced in §7.
- **Payout provider**: who holds the IBAN encryption keys and who can decrypt for a
  payout run.

## Deferred items (see `docs/part2-readiness.md`)

- Captcha / bot protection on signup and bid creation.
- Google sign-in and Apple sign-in.
- Automatic liveness detection (the current face video is a manual review artifact).
- Push notifications (reminders are in-app only today).

---

# Part 4 — service gallery, bidding, chat/call, change requests (gaps only)

Everything below is **missing from `openapi.json` as of 2026-11-28**. Each app feature is
built against the contract here, unit-tested with mocks, and hidden behind a flag in
`lib/capabilities.ts` that is OFF, so nothing calls the live API today.

## §19.1 Average price per service

- **Current**: `GET /services` returns `price_from`, `price_to`, `price_range` only.
- **Required**: an average the app may display on cards.
- **Contract**: add `average_price` (decimal string) to `ServiceListResponse` and
  `ServiceResponse`.
- **Rule**: compute server-side over active services only; if suppressed, omit the field
  (the app then keeps showing the real range).
- **Tests**: field present/absent; range still correct; no average when `price_to` null.
- **App feature**: service cards (Phase 1.2).

## §19.2 Recommendation trigger on job creation

- **Current**: no endpoint; `JobBidsResponse.recommended` implies scoring runs on create.
- **Required**: confirm it is automatic. If not, provide `POST /jobs/{job_id}/recommend`
  (idempotent) returning `{ started: true, already_running: false }`.
- **App feature**: the "Finding the best SkillBuddies…" state (Phase 2.2).

## §19.3 Saved card enforced on job creation

- **Current**: no payment-method/saved-card endpoint; `PaymentMethod` is a plan enum.
- **Required**: `GET /payment-methods` → `[{ id, brand, last4, exp_month, exp_year, is_default }]`
  and a **server-side 422** `CARD_REQUIRED` from `POST /jobs` when the client has none.
- **Tests**: no card → 422 and the app opens the add-card step; card added → job created.
- **App feature**: Post Job final step (Phase 2.3).

## §19.4 Urgent 12-hour rule on job creation

- **Current**: `POST /jobs` accepts any `URGENT` milestone; no window validation.
- **Required**: reject 422 `URGENT_SLOT_OUTSIDE_WINDOW` when an urgent milestone slot
  starts later than `now + 12 h` (Europe/Tallinn, inclusive), or has already started.
- **App rule**: `URGENT_WINDOW_HOURS = 12` in `constants/urgent.ts`.
- **App feature**: urgent booking step (Phase 2.1).

## §19.5 Chat (conversations, messages, close, unread, notification)

- **Current**: none.
- **Required**:
  - `POST /jobs/{job_id}/conversations { provider_id }` → `{ id }` (reuse if it exists —
    unique on `(job_id, provider_id)`).
  - `GET /conversations` → `[{ id, job_id, job_title, other_first_name, last_message,
    last_message_at, unread_count, closed_at }]`, newest activity first.
  - `GET /conversations/{id}/messages?before&limit` → `[{ id, body, sender_side, kind:
    "TEXT"|"SYSTEM", created_at }]`; `POST …/messages { body }`.
  - `POST /conversations/{id}/close` (client only) and `…/reopen` if supported.
- **Server rules**: before assignment only the CLIENT may create a conversation; the
  provider may read/reply once it exists; after assignment either side may start; a
  closed conversation is read-only.
- **Notification**: when a client starts a chat, the provider's inbox gets
  `"The client of <job title> wants to talk"` with the conversation id.
- **App feature**: Phase 4 (flag `chat` OFF).

## §19.6 Masked call

- **Current**: none. `tel:` must not be used with a number the backend did not return.
- **Required**: `POST /jobs/{job_id}/call { provider_id }` → `{ dial_number, expires_at }`
  (a masked/proxy number), same role rules as chat.
- **App feature**: call button (flag `call` OFF).

## §19.7 Job change requests (time and price, separate)

- **Current**: none.
- **Required**:
  - `POST /jobs/{job_id}/change-requests { kind: "TIME"|"PRICE", to_hours?, to_price?,
    message? }` → one row per item.
  - `GET /jobs/{job_id}/change-requests` → `[{ id, kind, status, from_hours, to_hours,
    from_price, to_price, requested_by, created_at, resolved_at }]`.
  - `POST …/{id}/accept`, `…/{id}/decline`, `…/{id}/cancel` (client).
- **Validation**: price strictly greater, ≤ 2 decimals; hours whole, keep the day’s work
  finished by 23:00; only PENDING may transition; expiry (e.g. 48 h) is the boss’s call.
- **Payment**: an accepted PRICE increase must state how the extra amount is charged.
- **App feature**: Phase 5.1 (flag `changeRequests` OFF).

## §19.8 Job versions for every edit

- **Current**: only `status_history` (status, note, changed_by, created_at).
- **Required**: `GET /jobs/{job_id}/versions` → `[{ id, version, created_at, author_side,
  description, expected_hours, final_price, days: [{ date, slots, expected_hours, note }] }]`,
  one row per edit (client edit, accepted change request, any backend change).
- **App feature**: Edit history + Compare (flag `jobVersions` OFF; `lib/jobDiff.ts`).

## §19.9 Provider cancel of an accepted job, with a reason

- **Current**: `POST /jobs/{job_id}/provider-cancel` exists; the body has no reason.
- **Required**: accept `{ reason }` (3–255 chars, canonical English preset or free text)
  and return any consequence text (`penalty_message`), which the app shows verbatim.
- **App feature**: Phase 6.2 (flag `providerCancel` ON, reason UI pending).

## §19.10 Feed visibility rules

- **Current**: `GET /providers/me/nearby-jobs` filters by skill/distance only.
- **Required**: exclude jobs assigned to another provider, hide them immediately, and
  return them again when the client restarts the bidding timer; a taken job’s own bid
  must read `REJECTED` with `rejection_reason = "CLIENT_SELECTED_ANOTHER"`.
- **App feature**: Phase 6.3 (existing 30 s/focus refresh; backend is authoritative).

## §19.11 Points value and rounding

- **Confirmed in the app**: 1 point = €0.10, cents → points HALF-UP to whole points
  (`constants/pricing.ts`). Invoice/ledger payloads should state `points_equivalent` so
  the app never has to derive a payable figure from points.

## Message for Zeyshan (copy-paste)

> Hi Zeyshan — Part 4 audit of the live OpenAPI. The app is already built against these
> but every one is hidden behind a flag because the endpoint is missing:
> 1) `average_price` on service responses (cards must show a real average, not one we invent);
> 2) confirmation that recommendation scoring runs automatically on job creation;
> 3) saved-card endpoint + a server-side `CARD_REQUIRED` on `POST /jobs`;
> 4) a 422 on urgent jobs whose slot starts later than 12 h from now (Europe/Tallinn);
> 5) chat: conversations/messages/close/unread + the inbox notification when a client
>    starts a chat, with the who-may-start rules (client only before assignment);
> 6) a masked-call session endpoint (`POST /jobs/{id}/call` → proxy number);
> 7) change requests: separate TIME and PRICE rows, per-request accept/decline, and how the
>    extra payment is charged;
> 8) `GET /jobs/{id}/versions` returning the full day/slot/hours/price snapshot per edit;
> 9) `reason` on provider-cancel and the consequence text (we show only what you return);
> 10) feed visibility: hide jobs assigned to another provider, return them when the timer
>     restarts, and mark the losing bids `REJECTED` with `CLIENT_SELECTED_ANOTHER`.
>
> Full contracts (payloads, validation, tests) are in `docs/backend-handover-all.md` §19.
> Also: 1 credit point = €0.10, rounded half-up — please include `points_equivalent` on
> invoice/ledger rows.

## Part 4 — open questions for the boss

- The "Decisions" section with the new cancellation-fee rules has not been received.
- May providers see the full street address before assignment?
- Source of the "average price" (server-computed field vs none).
- Should ledger/payout rows show points next to EUR?
- Where "Decline" lives after View Profile | Chat | Accept Bid.
- Expiry of pending change requests and the extra-payment handling.
