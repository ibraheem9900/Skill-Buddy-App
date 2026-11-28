# Part 4 audit — service gallery, booking steps, bidding, chat/call

Date: 2026-11-28 · Source: `https://api.skillbuddy.zeyshan.com/openapi.json` (178 501 bytes, fetched read-only) · Read-only phase: no endpoint was called with anything but GET.

## 0. What exists in the live spec (real schemas)

| Area | Endpoint(s) | Real fields that matter |
|---|---|---|
| Services | `GET /services`, `GET /services/{id}`, `GET /categories/{id}/services` | `price_from`, `price_to`, `price_range` (numeric **strings**), `is_active`, `status`. **No average-price field.** |
| Categories | `GET /categories`, `GET /categories/{id}` | `is_active`, `status` |
| Job create | `POST /jobs` | `service_id, category_id, title, description, request_type (URGENT/REGULAR), booking_type, milestones[{date,time_slots,expected_hours}], address, is_draft`; **no slots or urgency window are validated client-side by the API** |
| Job read | `GET /jobs`, `GET /jobs/{id}` | `is_urgent, is_bidding_open, bidding_ends_at, remaining_bidding_seconds, timer_restart_count, can_restart_timer, can_convert_to_urgent/regular, assigned_provider_id, address, status_history, milestones[].time_slots/arrival_options/expected_hours` |
| Recommendation | — (no trigger endpoint) | Bids are scored on creation/refresh; `JobBidsResponse { job_id, recommended, other_offers, favourites, total_bids }` |
| Bids | `GET /jobs/{id}/bids`, `POST /jobs/{id}/bids/{bid_id}/accept`, `/reject`, `/favourite` (PUT/DELETE), `POST /jobs/{id}/restart-timer` | `BidResponse`: `offered_price, total_eta_minutes, milestones, status, is_favourite, distance_km, distance_score, star_rating_score, badge_tier_score, credibility_score, total_score, is_recommended, created_at`; `BidProviderSummary`: `star_rating, badge_count, badge_tier, credibility_score, total_jobs_completed` |
| Chat | **none** | no conversation/message/unread endpoint in the spec |
| Call | **none** | no masked-call/session endpoint; `tel:` only if the backend returned a number |
| Notifications | **none** | no notifications/inbox endpoint |
| Job versions | **none** | only `status_history {status, note, changed_by, created_at}` |
| Change requests | **none** | no client/provider change-request endpoint |
| Provider cancel | `POST /jobs/{id}/provider-cancel` | exists, but the request body has **no reason field** in the spec |
| Saved card | **none** | `PaymentMethod` is the plan enum (`PAY_NOW/PAY_LATER/INSTALLMENTS/CREDIT_POINTS`), not a card store |
| Nearby jobs | `GET /providers/me/nearby-jobs` | `NearbyJobResponse { job_id, service_id, category_id, title, request_type, bidding_ends_at, distance_km, matches_skill }` |

## 1. Part 4 item classification

| # | Item | State before Part 4 | Capability now |
|---|---|---|---|
| 1.1 | Shared money/points module, `<Price/>` | **MISSING** — points were `Math.round(price)` in `ServiceCard` (€30 → 30 pts, wrong) and `€` strings in 17 files | **API n/a (local)** — implemented |
| 1.2 | Average price on service cards | **PARTIAL** — real `price_from/price_to` shown as EUR only (`lib/servicePrice.ts`), no points, no average field | **API gap**: average field does not exist → show real range in EUR + points |
| 1.3 | Prices everywhere on shared `<Price/>` | **PARTIAL** — 17 raw `€${…}` formatters remain | local work, partially done (see report) |
| 2.1 | Urgent 12-hour slot rule | **MISSING** — no 12-hour rule anywhere | local (no API validation) — implemented as pure logic + constants |
| 2.2 | Recommendation trigger after post | **MISSING** — no trigger endpoint; backend runs on create | **capability `recommendationTrigger` OFF** |
| 2.3 | Saved-card gate on job submit | **MISSING** | **capability `savedCardStatus` OFF** (dummy local source) |
| 2.4 | "Service not available" states | **MISSING** — `svcd_unavailable` text exists, no shared component | real `is_active`/`status` exist on detail → implemented helper |
| 3.1–3.4 | Bid card, quick actions, top 3, "See all" filters | **PARTIAL** — `BidCard`/`jobBidsLive` exist; no backend order/top-3/filter module | **API exists** → implemented in `lib/bidRanking.ts` |
| 3.5 | Bids keep arriving without resetting scroll | **PARTIAL** — 30 s refresh exists | new-bids pill helper added |
| 3.6 | No-bids screen + reopen timer | **PARTIAL** — `jobRestartTimer` exists | **API exists** (`restart-timer`, `timer_restart_count`) → implemented |
| 4 | Chat + call | **MISSING** | **capability `chat` OFF, `call` OFF** |
| 5.1 | Change requests | **MISSING** | **capability `changeRequests` OFF** |
| 5.2 | Job versions + compare | **MISSING** | **capability `jobVersions` OFF** |
| 6.1 | Client snapshot for providers | **COMPLETE** (Part 3 client profile + card) | verified, unchanged |
| 6.2 | Provider cancel with required reason | **PARTIAL** — `providerCancel` call exists, no reason UI | **API exists**, reason is a handover addition |
| 6.3 | Feed visibility (disappear/reappear) | **PARTIAL** — 30 s + focus refresh exists (`nearbyJobs`, `hiddenJobs` with stale-id guard) | backend rule → handover |
| 7 | Cancellation fee table in ONE file | **COMPLETE** — `lib/cancellationFee.ts` (+ `constants/`), €5 < 24 h, €10 < 12 h, strictly less-than | no change (rules pending boss) |

## 2. Capability flags (`lib/capabilities.ts`)

| Flag | Default | Why |
|---|---|---|
| `chat` | **OFF** | no conversation/message endpoint |
| `call` | **OFF** | no masked-call endpoint |
| `changeRequests` | **OFF** | no endpoint |
| `jobVersions` | **OFF** | no endpoint |
| `recommendationTrigger` | **OFF** | no trigger endpoint (backend automatic) |
| `restartTimer` | **ON** | `POST /restart-timer` |
| `providerCancel` | **ON** | `POST /provider-cancel` |
| `savedCardStatus` | **OFF** | no payment-method endpoint |
| `noProvidersFlag` | **OFF** | no flag on `JobResponse` |
| `notifications` | **OFF** | no notifications endpoint |

A 404/405/501 at runtime switches the flag off for the session (`capabilityFromStatus`); 5xx never does.

## 3. Git / EAS state (read-only)

- Current branch before this round: `feature/part3-20261128` (Part 3, 5 commits, **unpushed**), based on `release/parts-1-2-20261128` (`67b2fee`, pushed).
- Remote: `origin https://github.com/ibraheem9900/Skill-Buddy-App.git`.
- `.gitignore` covers `.freebuff/`, `.eascli/`, `.env*`, `*.jks`, `*.keystore`, `google-services.json`, `*.pem`.
- `app.json`: version `1.0.5`, `runtimeVersion: "1.0.5"` (fixed string, not fingerprint), android package `com.ibraheem1122.skillbuddy`, plugins unchanged since the last build.
- `eas.json`: `preview` = internal APK on channel `preview`, `production-apk` = internal APK on channel `preview`, `production` = store. `appVersionSource: remote`.
- Latest Android builds (`eas build:list --limit 5`):

| Build ID | Status | Profile | Commit | Artifact |
|---|---|---|---|---|
| `f53b89af-834b-4fd2-a928-9a02732e8b41` | FINISHED | preview | `b4f9269` ("runtimeVersion 1.0.5, camera plugin without microphone") | APK |
| `5a1120e8-…` | FINISHED | preview | `a2a7c04` | APK |
| `a9094042-…` | FINISHED | preview | `a2a7c04` | APK |
| `763ae6c9-…` | FINISHED | preview | `a2a7c04` | APK |
| `fe0cbcdd-…` | FINISHED | production-apk | unknown | APK |

`b4f9269` is an **ancestor of HEAD**, and every Part 3/4 change is JavaScript with **no new dependency, no plugin, no permission and no `runtimeVersion` change** — evidence for the Phase 10 OTA decision.
