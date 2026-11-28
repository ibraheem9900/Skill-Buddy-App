# SkillBuddy API audit — Bids, Jobs, Days, Addresses

**Date:** 2026-11-24
**Sources of truth:** `https://api.skillbuddy.zeyshan.com/openapi.json` (OpenAPI 3.1.0,
`info.version` 1.0.0, **116 paths / 147 schemas**, downloaded in full and parsed) and
`https://api.skillbuddy.zeyshan.com/docs`.
**Method:** every claim below comes from a schema or a real HTTP response. Nothing was
written to the live server — GET only. No token or secret appears in this document.

---

## 1. Phase 0 — what is in this workspace

| Question | Answer |
| --- | --- |
| Backend repo available? | **NO.** No `main.py`, no `app/`, `src/`, `alembic.ini`, `alembic/`, `requirements.txt`, `pyproject.toml`, or model/schema/router Python anywhere. The only `.py` files are one-off i18n/bundle helper scripts. |
| Backend ORM / migrations / tests / run command | **Unknown — cannot be determined.** Not guessed. |
| Mobile app repo (React Native + Expo) | `Skill-Buddy-App/artifacts/skillbuddy` (Expo SDK app, Expo Router, TypeScript, pnpm workspace). |
| Consequence | Phase 3 is delivered as the **fallback**: complete copy-paste FastAPI code in `docs/backend-patches/`, with `TODO(verify)` markers for every name that could not be confirmed, plus a message for Zeyshan. |

Live checks possible without credentials: `GET /docs` → 200. **Every API endpoint** answers
`401 {"detail":"Not authenticated"}` (`/time-slots`, `/jobs`, `/jobs/1/bids`, `/addresses`),
and the app's `.env` contains only Google Maps/Places keys — **no test login is configured**,
so no authenticated response could be captured. Nothing about response *values* below is
claimed from a live body; only from schema + the app's recorded measurements.

---

## 2. Phase 1 — Swagger verification

Everything you listed exists. Differences from your reading:

| You said | Actually (openapi.json) |
| --- | --- |
| "possibly more (accept/decline/favourite/restart timer: check)" | **All exist.** Accept, reject, favourite (`POST`), unfavourite (`DELETE`), withdraw, plus `GET /api/v1/bids/mine`. Restart timer is **job-level**: `POST /api/v1/jobs/{job_id}/restart-timer` — there is no per-bid restart. |
| `arrival_time` "looks time-only" | Correct — but `BidMilestoneInput.arrival_time` is `format: time`, and it must be one of that milestone's `arrival_options`. The **response** also carries `arrival_at` (full date-time) and `scheduled_date`, so per-day date+time IS available on read. |
| Bid response fields | All present, plus `expired_at`, `expiry_reason`, `favourited_at`, `is_favourite`, `eta_minutes` (legacy), `created_at`, `updated_at`. `JobBidsResponse` also carries `favourites` and `total_bids`. |
| `job_id` integer path param | Confirmed on all seven bid operations. |
| 422 default shape | Confirmed: `{"detail":[{"loc","msg","type","input","ctx"}]}`. |

Also verified and relevant: `GET /api/v1/time-slots` (slot catalogue **with 30-minute
`arrival_options`**), full milestone CRUD, `POST /jobs/{id}/publish`, address CRUD with `PUT`.

---

## 3. Phase 2 — field-by-field mapping

### A. Client "Bids" screen

| App needs | Backend | Verdict |
| --- | --- | --- |
| Job title | `JobResponse.title` / `JobListResponse.title` | ✅ |
| Urgency "Regular" | `JobResponse.request_type` (`URGENT`/`REGULAR`) + `is_urgent` | ✅ |
| Bids count | `JobBidsResponse.total_bids` | ✅ (server count, not the array lengths) |
| Countdown `closes_at` | `JobResponse.bidding_ends_at`, `remaining_bidding_seconds` | ⚠️ exists, but **not in `JobBidsResponse`** — a second request is required |
| Countdown `server_time` | — | ❌ **nowhere in the API.** The timer can only use the phone clock, or the HTTP `Date` header |
| `restarts_used` | `JobResponse.timer_restart_count` | ⚠️ exists on the job, not on the bids response |
| `restarts_max` | — | ❌ missing; the product's 3 is hardcoded in the app |
| "Restart timer" endpoint | `POST /jobs/{job_id}/restart-timer` → `JobActionResponse` | ✅ (job-level, which is correct) |
| "Recommended SkillBuddies", `is_recommended`, ordered by `total_score` | `JobBidsResponse.recommended` (top 3), `other_offers`, `BidResponse.is_recommended`, `total_score` | ✅ split is server-side |
| Provider photo | `provider.profile_photo_url` (nullable string) | ⚠️ nullable ✅, but the schema does **not** guarantee it is absolute HTTPS — must be normalised client-side |
| Name / rating / jobs done / badges | `provider.name`, `star_rating`, `total_jobs_completed`, `badge_count`, `badge_tier` | ✅ |
| Distance | `distance_km` (decimal **string**, nullable) | ⚠️ unit is in the name, precision undocumented, `null` = unknown |
| Offered price EUR | `offered_price` (decimal **string**) | ✅ EUR, 2 decimals enforced on write |
| Per-day arrival times | `milestones[].arrival_at` (date-time), `.scheduled_date`, `.arrival_time`, `.sequence` | ✅ **full instant exists** — no need for the message-line workaround |
| Accept / Decline | `POST …/accept`, `POST …/reject` (+ optional `reason` ≤255) | ✅ (measured 404/422 behaviour in `services/api.ts`) |
| View profile | `GET /providers/{provider_id}/reviews`, `/providers/{provider_id}/skills`; no public provider-by-id endpoint | ⚠️ no `GET /providers/{id}` — the sheet can only show the bid's own snapshot |

### B. "Provider details" sheet

| App needs | Backend | Verdict |
| --- | --- | --- |
| Avatar absolute HTTPS or null | `provider.profile_photo_url` | ⚠️ nullable ✅, absolute not guaranteed |
| Name | `provider.name` | ✅ |
| Badges | `provider.badge_count`, `badge_tier` | ✅ |
| Offered price | `offered_price` (string) | ✅ |
| Per-day arrival "Day 1 · Tue 24 Nov 8:30 AM" | `milestones[].sequence` + `.scheduled_date` + `.arrival_at` (tz-aware) | ✅ — but there is **no `slot_window`** field, and no `day_id` label (id is `milestone_id`) |
| Rating | `provider.star_rating` (number) | ✅ |
| Jobs completed | `provider.total_jobs_completed` | ✅ |
| Acceptance rate + unit | `provider.acceptance_rate` (integer) | ⚠️ unit **not documented**; integer + the app's "out of 100" usage implies percent |
| Avg response time + unit + null | `provider.response_time_avg` (integer, **not nullable**) | ⚠️ unit undocumented (almost certainly **minutes**); cannot express "no data" |
| Distance + unit | `distance_km` | ⚠️ km in the name; nullable |
| Status | `BidResponse.status` enum `PENDING/ACCEPTED/REJECTED/WITHDRAWN/EXPIRED` | ✅ |
| Submitted date-time | `BidResponse.created_at` | ✅ |
| Provider message (nullable) | `BidResponse.message` (nullable, ≤1000) | ✅ |

### C. Provider side

| App needs | Backend | Verdict |
| --- | --- | --- |
| Create bid | `POST /jobs/{job_id}/bids` (`offered_price`, `message`, `milestones[]`) | ✅ |
| Update bid | `PUT /jobs/{job_id}/bids/{bid_id}` (all fields optional) | ✅ |
| Withdraw | `POST …/withdraw` | ✅ endpoint; ⚠️ **not wrapped in the app's service layer** |
| My bid for this job | `GET …/bids/mine` | ✅ |
| All my bids | `GET /bids/mine` (`status`, `limit`, `offset`) | ⚠️ bare array, no total → paging is guesswork |

### D. Job DAYS

| App needs | Backend | Verdict |
| --- | --- | --- |
| Are "milestones" the same as job days? | **Yes.** `JobMilestoneResponse` = one day: `sequence` (1-based), `scheduled_date`, `time_slots`, `arrival_options`, `expected_hours`, status lifecycle | ✅ concept matches; only the *name* differs |
| Day number | `sequence` | ⚠️ no `day_number` field (same value, different name) |
| Recompute order on add/delete | server behaviour, undocumented | ⚠️ unverifiable without a write |
| Per-day note | `JobMilestoneResponse.note` (nullable string) | ⚠️ **read works, write impossible** — `JobMilestoneCreate`/`Update` have no `note` |
| Note returned to providers in job details | `GET /jobs/{job_id}` includes `milestones[]` with `note` | ✅ (provider job-detail read) |
| "Anytime" slot | Slot catalogue is data (`GET /time-slots`); no enum in the schema. The app has seen an `ANYTIME`-style full-day row | ⚠️ cannot re-verify unauthenticated; catalogue should expose `is_anytime` |
| Slot catalogue | `GET /time-slots` → `code,label,start_time,end_time,window,arrival_options,sort_order`, `arrival_options` = 30-min marks | ✅ (equivalent to the requested `/meta/time-slots`; missing `timezone`, `day_end_time`, `note_max_length`) |
| Edit-day endpoint | `PATCH /jobs/{job_id}/milestones/{milestone_id}` (+ `PUT` full, `DELETE`) | ✅ **already exists** |
| Atomic bulk replace | — | ❌ missing |
| `days[]` alias | — | ❌ missing (only `milestones[]`) |
| `expected_hours` type | `JobMilestoneCreate`: number ≤24; `Response`: decimal **string** | ⚠️ inconsistent types; ceiling (11 PM rule) not enforced |

### E. Accept/Decline, "Short Listed", addresses

| App needs | Backend | Verdict |
| --- | --- | --- |
| Accept bid | `POST …/accept` | ✅ |
| Decline bid | `POST …/reject` | ✅ |
| Status "Short Listed" | **No such `BidStatus`.** Shortlisting is `POST/DELETE …/favourite` + `is_favourite` + `favourited_at` + `JobBidsResponse.favourites` | ⚠️ **differs** — model it as a flag, not a status |
| Edit Address accepts the same payload as Add | `AddressUpdate` and `AddressCreate` have **identical** field sets; `PUT /addresses/{id}` | ✅ already true |
| Tallinn-only validation | not visible in the schema | ❌ unverifiable / no documented error |
| `apartment` | not in any address schema (`landmark` is the only free-text extra) | ❌ missing (app writes apartment into `landmark`) |
| `is_default` | not in `AddressCreate`/`Update`/`Response` | ❌ missing (the app sends it; it is silently ignored) |
| `place_id`, `country_code`, `city`, `county` text | the API uses `country_id`/`county_id`/`city_id` numeric ids + `formatted_address` | ⚠️ differs from the requested payload — ids are the real contract |

### Contract quality (cross-cutting)

| Item | Verdict |
| --- | --- |
| `arrival_time` time-only | ⚠️ input yes (`format: time`, "HH:MM"); output also gives `arrival_at` (full instant) |
| What `milestone_id` references | ✅ a `JobMilestone` of **that** job (validated server-side: "Exactly one entry per job milestone") |
| `offered_price` constraints | ✅ `exclusiveMinimum: 0`, ≤2 decimals (string pattern / `decimal_places`); ❌ **no maximum** — Swagger's example prints a 600-digit number |
| `distance_km` | ⚠️ string, no max, no precision, no unit field; `null` semantics undocumented |
| Units of `acceptance_rate`, `response_time_avg`, `distance_km` | ❌ undocumented in every schema description |
| Price currency | ✅ EUR (schema description on `BidCreate.offered_price`: "EUR, whole booking") |
| `profile_photo_url` absolute/HTTPS/reachable | ⚠️ nothing in the schema; not reachable to test without an authenticated response |
| Status casing | ✅ UPPER_SNAKE enums everywhere; `JobStatus`/`MilestoneStatus`/`BidStatus` are distinct |
| ISO 8601 with timezone | ⚠️ `format: date-time` (FastAPI → `+00:00`); a **client must not assume** an offset is present, and `arrival_time` is deliberately local |
| Pagination/sorting | ⚠️ `GET /bids/mine` paginates but returns a bare array (no total); `GET /jobs/{id}/bids` has **no** paging/sorting at all; `GET /jobs` and galleries do |
| Documented 401/403/404/409 | ❌ **only 422 is documented** on every operation examined (401/403/404/405 were measured by the app and are undocumented) |
| Bidding-window fields on bids | ❌ absent from `JobBidsResponse` (they live on `JobResponse`) |

---

## 4. Mobile app integration status

The app is **already integrated**, not mocked, for these flows:

| Area | Where | Status |
| --- | --- | --- |
| Bids list | `hooks/useJobBids.ts` → `authApi.listJobBids` (REST + realtime + safety net) | live |
| Accept / decline | `authApi.acceptBid` / `rejectBid` | live |
| Bid create / update / mine / my-bids | `authApi.createBid` / `updateBid` / `getMyBid` / `listMyBids` | live |
| Restart timer | `authApi` `…/restart-timer` | live |
| Time slots | `services/timeSlots.ts` → `GET /time-slots`, normalised in `lib/apiTimeSlots` | live |
| Job create / publish / list | `services/api.ts`, `lib/jobCreate` | live |
| Addresses | `authApi.getAddresses` / `getAddress` / `updateAddress` / `deleteAddress`, `lib/addressSave` | live |
| Milestone (day) CRUD | — | **not wrapped at all** (now added — see §6) |
| Withdraw / favourite | — | **not wrapped** (now added — see §6) |

Type mismatches found in `types/index.ts` (all fixed in §6):

1. `BidResponse` declared `acceptance_rate_score` and `response_time_score` — **neither exists** in the schema; nothing displays them.
2. `BidResponse` was missing `is_favourite`, `favourited_at`, `expired_at`, `expiry_reason`.
3. `JobBidsResponse` was missing `favourites`.
4. No type existed for the bidding block (`closes_at`/`server_time`/restarts) — added as `BiddingInfo`, explicitly marked "not returned yet".
5. Stale prose comments in `lib/jobBooking.ts`, `lib/postWizard.ts`, `lib/jobCreate.ts`, `lib/repostJob.ts` still describe `JobMilestoneCreate` as `scheduled_at`-only. The **code** is correct (`date` + `time_slots`); only the comments are stale. Left as-is (comment-only, no behaviour risk) and recorded here.

---

## 5. Prioritized gaps

### BLOCKER

| # | Gap | Why it blocks |
| --- | --- | --- |
| B1 | `note` not writable (`JobMilestoneCreate`/`Update`) | the per-day "Note for the Pilot" cannot be saved at all |
| B2 | No `server_time` in any response | the bidding countdown is anchored to the phone clock; a device minutes off shows a wrong deadline and can let a user try to bid after close |
| B3 | `JobBidsResponse` has no bidding block | the Bids screen issues a second request for `bidding_ends_at` and still lacks `restarts_*` |

### NEEDS CHANGE

| # | Gap |
| --- | --- |
| N1 | Slot rules unenforced: `anytime` exclusivity, unknown/duplicate codes, "already ended today", hours ceiling |
| N2 | `expected_hours` type differs between request (number) and response (decimal string) |
| N3 | `restarts_max` missing (app hardcodes 3) |
| N4 | No `days` alias and no atomic bulk replace (`PUT /jobs/{id}/days`) |
| N5 | `offered_price` has no upper bound; Swagger example is absurd (documentation quality) |
| N6 | Units undocumented: `acceptance_rate` (%), `response_time_avg` (minutes), `distance_km` (km) |
| N7 | `response_time_avg` cannot be null → "no data" is indistinct from "0 minutes" |
| N8 | `profile_photo_url` absolute-HTTPS guarantee missing |
| N9 | Address schema has no `is_default`, no `apartment`, and no documented Tallinn rule |
| N10 | Only 422 documented — 401/403/404/409 undocumented on every endpoint |

### NICE TO HAVE

| # | Gap |
| --- | --- |
| X1 | "Short Listed" is not a status — the app should present `is_favourite`/`favourites` instead |
| X2 | `GET /bids/mine` returns a bare array (no total) |
| X3 | No `GET /providers/{id}` for the "View profile" action |
| X4 | Stale prose comments in four lib files (behaviour correct) |
| X5 | `distance_km` precision/formatting rules |

---

## 6. What was implemented on the mobile side

Strictly additive; no screen was rewired, and the live paths keep working.

| File | Change |
| --- | --- |
| `types/index.ts` | `JobMilestoneCreate.note?`; new `UpdateJobMilestoneRequest`; `BidResponse` gains `is_favourite`, `favourited_at`, `expired_at`, `expiry_reason` and loses the promise of the two invented score fields; `JobBidsResponse.favourites?`; new `BiddingInfo` |
| `services/api.ts` | new `withdrawBid`, `favouriteBid`, `unfavouriteBid`, `listJobMilestones`, `updateJobMilestone`, `replaceJobMilestone`, `deleteJobMilestone` (all id-validated like the existing bid calls) |
| `lib/apiUnits.ts` | `euroFromCents`, `kmFromMetres`, `humanizeSeconds`, `minutesFromSeconds`, `countdownClock`, `formatEuro`, `formatDistance`, `decimalOf` — every one returns `null` instead of NaN |
| `lib/apiErrors.ts` | backend code / Pydantic type / HTTP status → **one** i18n key; `apiErrorCode()` reads `{error:{code}}`, `"CODE: …"` details and 422 `detail[].type` |
| `lib/dayApi.ts` | `normalizeDayNote` (matches the backend rule), `DAY_NOTE_MAX`, `isDayNoteWithinLimit`, `dayNoteRemaining`, `buildDayUpdate` (partial PATCH: omit = keep, `null` = clear), `dayNumberOf`, `isValidApiId` |
| `context/translations/{en,de,et,lv,lt}.ts` | 16 `api_err_*` keys in all five dictionaries |
| `lib/__tests__/apiUnits.test.ts`, `apiErrors.test.ts`, `dayApi.test.ts` | new suites (also assert the five dictionaries really contain every key) |
| `scripts/run-lib-tests.cjs` | the three new suites registered |

**Note on languages:** the brief asked for `en, et, ru, lv, lt`. This project has **no
Russian dictionary** — its five locales are `en, de, et, lv, lt`. German is the fifth, so the
new keys were added there. Adding a `ru` locale would be a separate, app-wide decision.

---

## 7. Remaining blockers and why

1. **Backend code cannot be applied here** — the repo is not in the workspace. `docs/backend-patches/` is complete code, not an applied change. Nothing was committed to any branch and nothing was deployed.
2. **No authenticated live verification** — no test credentials exist in the workspace (`401` on every endpoint). Authenticated response *shapes* were therefore read from the schema, and the app's own recorded measurements (in `services/api.ts` comments) were treated as prior evidence, not re-verified.
3. **"Short Listed" needs a product decision**, not code: either present `is_favourite` as the label, or the backend adds a status.
4. **`apartment` needs Zeyshan's answer** — the app writes it into `landmark` today; the schema has no apartment field.

---

## 8. Next steps (in order)

1. Send `docs/backend-patches/message-for-zeyshan.md`; ask for B1–B3 first (they unblock the day-note UI and a trustworthy countdown).
2. When the backend returns `bidding`, switch `useJobBids` to that block instead of a second job fetch — the type already exists.
3. Once `note` is writable, build the Edit-Day note field on top of `lib/dayApi.buildDayUpdate` + `authApi.updateJobMilestone` (no new data rules needed).
4. Decide the "Short Listed" presentation (X1) and the `apartment`/`landmark` field (B9/N9).
5. Re-run the desktop suite: `node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit` and `node scripts/run-lib-tests.cjs`.
