# Client-side "Reject Bid" (Decline) — check report (2026-11-24)

## 1. Check table (live `openapi.json` + code)

| Item | Verdict | Evidence |
| --- | --- | --- |
| A1 endpoint | **EXISTS** | `POST /api/v1/jobs/{job_id}/bids/{bid_id}/reject` — OAuth2, integer path params, `200 → BidResponse`, responses `200`/`422` only |
| A1b request body | **required object, `reason` OPTIONAL** | `requestBody.required: true`, schema `BidRejectRequest = { reason?: string(maxLength 255) \| null }` — **no `required` array, no minLength, no enum**; the body must be sent but may be `{}` / `{"reason":null}` |
| A2 job owner only (403) · 404 unknown bid/job/mismatch | **UNDOCUMENTED** | not in the schema; no backend repo → **unverifiable** |
| A3 PENDING-only, else 409 | **UNDOCUMENTED** | real enum: `BidStatus = PENDING \| ACCEPTED \| REJECTED \| WITHDRAWN \| EXPIRED`; no reject rule documented. Whether a reject is still allowed after the bidding window closes is **not stated** |
| A4 success ⇒ `REJECTED` + `rejected_at` + `rejection_reason` | **fields exist, guarantee undocumented** | `rejection_reason: string\|null`, `rejected_at: date-time\|null` on `BidResponse`; no per-status promise |
| A5 job side effects | **UNDOCUMENTED** | nothing in the schema suggests a job change; app assumes none |
| A6 race safety / second call 409 | **UNDOCUMENTED / unverifiable** | no repo, no live write |
| A7 visibility after reject · `/bids/mine` | **UNDOCUMENTED backend / app handled** | `JobBidsResponse{recommended, other_offers, favourites, total_bids}` says nothing about rejected rows; `useJobBids` decrements `total_bids` locally and re-reads |
| A8 side effects (notification, acceptance_rate, re-bid) | **NOT DOCUMENTED** | no notification/chat path exists in `openapi.json` at all |
| A9 backend tests | **NOT AVAILABLE** | no backend repo in the workspace |
| B1 `rejectBid(jobId, bidId, reason)` | **EXISTS & CORRECT** | `services/api.ts` → `api.post<BidResponse>(…/reject, body: BidRejectRequest)`; `lib/bid.buildBidRejectRequest` trims and sends `null` for blank; id guards; no `any` |
| B2 Decline button | **EXISTS & CORRECT** | card + provider-sheet secondary button, only when `canRejectBid(bid, job, activeRole)` — `role === 'CLIENT'`, `status === 'PENDING'`, bid in this job, job `OPEN` unassigned/not cancelled/completed; otherwise handler `undefined`. Provider side never gets it |
| B3 confirm dialog + reason rule | **EXISTS & CORRECT** | `RejectBidSheet` (fade-in `BottomSheet`): provider photo/name/tier + formatted price + eta; **optional** free-text reason with `maxLength={255}` and a live `n/255` counter — matching the schema exactly (no min, no picker invented); confirm shows spinner + "Declining…", disabled, Back disabled; `inFlight` ref blocks a second call; modal blocks other cards |
| B4 refresh + success | **EXISTS & CORRECT** | success drops the server-returned bid id, re-reads the offers (so the backend's own groups/`total_bids` decide), shows a success alert. Job detail/list are deliberately **not** invalidated: no job field carries a bid count and the schema defines no job change on reject (documented in `hooks/useRejectBid.ts`); on a state refusal it does re-read the job |
| B5 errors + i18n | **EXISTS & CORRECT** | 422 → server `detail` on the reason field when it names `reason`, else alert; 400/409 → "no longer declinable" + re-read; 403/404 → own copy + re-read; network → sheet stays open, typed reason kept, re-read then retry; 5xx→server; 401→login. 21 `cbids_reject*` keys × **en/de/et/lv/lt** (no `ru` locale; German is 5th) |
| B6 status from `status` only | **EXISTS & CORRECT** | `adaptBid`/`adaptStatus` on the card; `bidRejectionReason` returns the reason only for `REJECTED` (tests: PENDING with a reason shows none, WITHDRAWN with stale text shows none, docs example with every timestamp filled shows nothing) |
| B7 decimal strings | **EXISTS & CORRECT** | `formatBidPriceLocale` in the dialog, `adaptBid` price/distance on the card (null/garbage/600-digit safe) |
| B8 `USE_REAL_BIDS_API` | **EXISTS & CORRECT** | flag in `useJobBids`; demo offers still render and decline through the same UI |
| B9 provider sees REJECTED + reason | **EXISTS & CORRECT** | `app/job/[id]/bid.tsx` renders a "Reason" row from `bidRejectionReason(bid)`; `components/MyBidsCard.tsx` does the same on the provider's My Bids card |

**Repos:** app = `Skill-Buddy-App/artifacts/skillbuddy` (branch `round16-wip`). **Backend repo: absent** (no `main.py`/`app/`/`alembic/`/`requirements.txt`/`pyproject.toml`) → no tests to run, nothing to branch.

## 2. What changed

**No changes needed — no code file was touched.** Every B item exists and matches the contract; the one thing worth calling out is that the app's reason rule is exactly the schema's (`reason` optional, nullable, ≤255, body still required) — confirmed against `openapi.json` this session, so no `docs/backend-patches/reject-bid-api.md` was written: the gaps are undocumented refusal codes, not missing behaviour.

**Accept / Withdraw / Favourite:** Accept → real `POST …/accept`; Withdraw → real `POST …/withdraw`; **Favourite is not wired** — `favouriteBid` (POST) / `unfavouriteBid` (DELETE) exist in `services/api.ts` but no hook or button calls them (only the read-side Favourites group is rendered). Reported, not changed.

## 3. Open business questions (current behaviour only)

1. **Job after a reject** — nothing is changed locally; the schema documents no job mutation, so the app assumes none.
2. **Provider notification** — no notification endpoint exists in the API; the app updates the provider's own screens only by re-reading.
3. **Re-bid after rejection** — undefined in the schema; the app does not offer it (the provider's card shows the REJECTED state and reason, no new-bid form on that path).
4. **acceptance_rate / credibility** — no schema text; the app only renders what the server returns.
5. **Is the reason shown to the provider?** The app shows `rejection_reason` on the provider's own bid card and job bid screen whenever `status === 'REJECTED'`; whether the backend exposes it to the provider in `/bids/mine` is not documented but the field is shared in `BidResponse`.

## 4. Remaining backend gaps for Zeyshan (documentation only)

| # | Endpoint | Now | Required |
| --- | --- | --- | --- |
| 1 | `POST /jobs/{id}/bids/{bid_id}/reject` | only `200`/`422` documented | document `403` (not the job's client), `404` (unknown bid/job, `bid_id` not in `job_id`), `409` (bid not PENDING, job decided) — e.g. `{"detail":"Bid can no longer be rejected.","code":"BID_NOT_REJECTABLE"}` — and that a repeat is `409`, not `500` |
| 2 | same | success guarantee unstated | state that `200` returns `status:"REJECTED"` with `rejected_at` and the stored `rejection_reason`, `updated_at` refreshed |
| 3 | `BidRejectRequest` | `reason` optional/≤255 confirmed | say whether an omitted/blank reason is stored as `null` and whether a predefined reason list is expected |
| 4 | job side effects | unstated | confirm a reject changes **nothing** on the job (status, assignment, bidding timer) |
| 5 | race safety | unstated | confirm concurrent accept/reject/withdraw are serialised (exactly one winner, rest `409`) |
| 6 | visibility | unstated | where the REJECTED bid appears in `GET /jobs/{id}/bids` and whether `total_bids` still counts it; and that the provider's `/bids/mine` returns `rejection_reason` |

Example (gap 1): `POST /api/v1/jobs/42/bids/77/reject` → `409 {"detail":"Bid can no longer be rejected.","code":"BID_NOT_REJECTABLE"}`.

## 5. Message for Zeyshan

> The client "Reject Bid" (Decline) flow needs **no backend change** on our side — `POST /jobs/{job_id}/bids/{bid_id}/reject` with `BidRejectRequest{reason?: string≤255|null}` is wired and matches the schema (we send `{"reason": null}` when the client leaves it blank). I sent no POST to the live API and only read `openapi.json`. Please document: (1) the real refusals — `403` (not the job's client), `404` (bid/job missing, `bid_id` not in that `job_id`), `409` for a bid that is no longer PENDING or a job already decided, and confirm a repeat call is `409` not `500`; (2) that a successful reject returns `status:"REJECTED"` with `rejected_at` and the stored `rejection_reason`; (3) whether a reject changes anything on the job (we currently assume nothing) and whether it is still allowed once the bidding window has closed; (4) whether concurrent accept/reject/withdraw are serialised; (5) where the REJECTED bid appears in `GET /jobs/{id}/bids` and whether `total_bids` still counts it. Also: is the provider notified, does a rejection affect `acceptance_rate`/credibility, and may the provider re-bid on the same job?

## 6. Not verified / limits

No authenticated request was possible: `.env` holds only Google Maps/Places keys, so endpoints answer `401 {"detail":"Not authenticated"}` — **no real reject response was seen**; ownership, 409s, race behaviour, job mutation, notifications and backend tests are **unverifiable**. No code changed, so no new test run was made: `bid.test.ts` (446 assertions) already covers the reject gate, the optional/255-char reason rule, the failure buckets and the status-only reason, and `bidsAdapter.test.ts` (72) the decimal-string parsing. The Decline sheet was **not visually checked** in an emulator — please tap Decline once in your build.

**Nothing was published or deployed; no EAS build or OTA update was run; Vercel untouched; no backend file, branch, migration or commit was created.**

---

# Client-side "Accept Bid" — check report (2026-11-24)

## 1. Check table (live `openapi.json` + code)

| Item | Verdict | Evidence |
| --- | --- | --- |
| A1 endpoint | **EXISTS** | `POST /api/v1/jobs/{job_id}/bids/{bid_id}/accept` — `security: OAuth2PasswordBearer`, `job_id`/`bid_id` **integer** path params, **no requestBody**, `200 → BidResponse`, responses `200`/`422` only |
| A2 job owner only (403) · 404 unknown bid/job/mismatch | **UNDOCUMENTED** | not in the schema; no backend repo → **unverifiable**, no claim made |
| A3 PENDING + job open only, else 409 | **UNDOCUMENTED** | real enum seen: `BidStatus = PENDING \| ACCEPTED \| REJECTED \| WITHDRAWN \| EXPIRED`; `JobStatus` has `OPEN`, `PAYMENT_PENDING`, `PROVIDER_ASSIGNED`, … but no accept rule is written down |
| A4 success ⇒ `ACCEPTED` + `accepted_at`, `updated_at` | **Field exists, guarantee undocumented** | `BidResponse.accepted_at: date-time\|null`, `status → BidStatus`; no per-status promise in the schema. Swagger's `status:"PENDING"` with every timestamp filled is a placeholder |
| A5 job side effects (`assigned_provider_id`, `assigned_at`, `status`, `is_bidding_open`, `remaining_bidding_seconds`) | **UNDOCUMENTED** | all five fields exist on `JobResponse`; which ones an accept mutates is not stated |
| A6 fate of the OTHER bids | **UNDOCUMENTED** | nothing in `JobBidsResponse`; app filters non-visible statuses (`useJobBids`), it does not assume they were auto-rejected |
| A7 race safety / second call 409 | **UNDOCUMENTED / unverifiable** | no repo, no live write allowed |
| A8 visibility after accept | **App-side handled; backend undocumented** | `lib/bid.bidStatus*` reads `status`; the screen pins the ACCEPTED bid in the header with its accepted stamp and empties the list; schema says nothing about post-accept grouping/`total_bids` |
| A9 other side effects | **NOT PRESENT in the API** | no chat/conversation and no notification path exists in `openapi.json`; payments do (`/payments/intent`, `/jobs/{id}/payments`, `/jobs/{id}/confirm-payment`). Acceptance-rate/credibility effect undocumented |
| A10 backend tests | **NOT AVAILABLE** | no backend repo in the workspace |
| B1 `acceptBid` service + types | **EXISTS & CORRECT** | `services/api.ts`: `acceptBid(jobId: number, bidId: number)` → `api.post<BidResponse>('/api/v1/jobs/{job}/bids/{bid}/accept')`, **no body**, id guards, no `any` |
| B2 Accept button gating | **EXISTS & CORRECT** | card button + provider-sheet button, both only when `canAcceptBid(bid, job, activeRole)` — `role === 'CLIENT'`, `status === 'PENDING'`, bid belongs to this job, job `OPEN` with nobody assigned and not cancelled/completed; elsewhere the handler is `undefined`, so no button exists. Provider side can never get it (`role` is from `useRole()`) |
| B3 confirm + loading + double-tap | **EXISTS & CORRECT** | `AcceptBidSheet` (fade-in `BottomSheet`) shows photo, provider name, tier and the formatted price with final-choice copy; confirm button shows `ActivityIndicator` + "Accepting…" and is disabled, Back disabled too; `inFlight` ref rejects a second call; the modal sheet blocks the other cards' Accept/Decline |
| B4 refresh + success + navigation | **EXISTS & CORRECT** | on success the hook invalidates job list + job detail, the screen then `refetchJob()` + `refresh()` and leaves via `router.replace` to the existing Payment screen (or Job Details when `PAYMENT_UI_ENABLED=false`); the accepted bid is pinned in the header with its real status and accepted time. Extra: a pre-send re-read rejects an offer edited/withdrawn meanwhile (`changed`/`stale`) and a lost reply re-reads the job before offering a retry |
| B5 error mapping + i18n | **EXISTS & CORRECT** | `acceptBidErrorKey`: 422→invalid, 400/409/stale→notallowed, 403→forbidden, 404→notfound, network→network, 5xx→server, `changed`→its own line; 401→login redirect; backend `detail` wins. 21 `cbids_accept*` keys × **en/de/et/lv/lt** (the project has no `ru`; German is its 5th) |
| B6 status from `status` only | **EXISTS & CORRECT** | `BidOfferCard` renders via `adaptBid`/`adaptStatus`; the "accepted" marker and the pinned header bid come from `status === 'ACCEPTED'`. `bid.test.ts` covers a PENDING bid with **all** timestamps filled |
| B7 decimal strings | **EXISTS & CORRECT** | `offered_price` → `formatBidPriceLocale`/`adaptPrice` (integer cents, rejects garbage/`1e600`/600-digit values, null → price row hidden); `distance_km` → `adaptDistance` ("30 m"/"1.2 km", padded values stripped) |
| B8 `USE_REAL_BIDS_API` | **EXISTS & CORRECT** | flag read in `hooks/useJobBids.ts`; off → `lib/bidsDemo.ts` offers still render through the same adapter. Unchanged |

**Repos:** mobile app = `Skill-Buddy-App/artifacts/skillbuddy` (branch `round16-wip`; tests `node scripts/run-lib-tests.cjs`, TS `node node_modules/typescript/bin/tsc -p <cfg> --noEmit`). **Backend repo: absent** (no `main.py`/`app/`/`alembic/`/`requirements.txt`/`pyproject.toml`).

## 2. What changed

**No changes needed — no code file was touched.** Every B item already exists and matches the documented contract, so per the decision rule nothing was refactored or rewritten. No `docs/backend-patches/accept-bid-api.md` was written on purpose: the endpoint, params, no-body contract and `200 → BidResponse` all exist, and the remaining gaps are *undocumented refusals/side effects*, not visible missing behaviour — generating FastAPI code for them would be inventing rules I cannot verify, which the task forbids.

**Decline / Withdraw / Favourite:** Decline → real `POST …/bids/{bid_id}/reject` (`useRejectBid` → `authApi.rejectBid`, body `BidRejectRequest`); Withdraw → real `POST …/bids/{bid_id}/withdraw` (`useMyBid.withdrawBid`); **Favourite is NOT wired** — `services/api.ts` has `favouriteBid` (POST) and `unfavouriteBid` (DELETE) against the real paths, but no hook, button or screen calls them; the client sees only the read-side Favourites group (`JobBidsResponse.favourites`). Reported, not changed (a shortlist toggle is a new feature, not a fix).

## 3. Open business questions (current behaviour only)

1. **Other bids after an accept** — the app neither assumes REJECTED nor rewrites them; it re-reads the list and the backend's own groups decide. Backend rule: undocumented.
2. **Job status after accept** — the app's confirmation copy says the provider is selected and other offers close, and that assignment happens after payment (the app routes straight to the existing Payment screen). `PAYMENT_PENDING` exists in `JobStatus`, but *which* fields an accept sets is undocumented; the app adopts only what it re-reads.
3. **Notifications / chat** — no chat/conversation and no notification endpoints exist in `openapi.json` at all, so nothing is wired. Payments paths do exist.
4. **acceptance_rate / credibility** — no schema text; the app only renders what the server returns.

## 4. Remaining backend gaps for Zeyshan (documentation only)

| # | Endpoint | Now | Required |
| --- | --- | --- | --- |
| 1 | `POST /jobs/{id}/bids/{bid_id}/accept` | only `200`/`422` documented | document `403` (not the job's client), `404` (unknown bid/job, `bid_id` not in `job_id`), `409` (bid not PENDING, job not `OPEN`, already assigned) — e.g. `{"detail":"Bid can no longer be accepted.","code":"BID_NOT_ACCEPTABLE"}` — and state a second call is `409`, not `500` |
| 2 | same | no success guarantee | state that `200` returns `status:"ACCEPTED"` with `accepted_at` and `updated_at` set |
| 3 | same | job mutation unstated | state exactly what changes on the job (which of `status`/`assigned_provider_id`/`assigned_at`/`is_bidding_open`/`remaining_bidding_seconds`) and what happens to the other bids (auto-rejected / expired / left PENDING) |
| 4 | race safety | unstated | state that concurrent accepts (or accept vs withdraw) are serialised by a row lock: exactly one `200`, the others `409` |
| 5 | `GET /jobs/{id}/bids` after accept | unstated | state where the ACCEPTED bid appears and whether `total_bids` still counts closed offers |

Example (gap 1): `POST /api/v1/jobs/42/bids/77/accept` → `409 {"detail":"Bid can no longer be accepted.","code":"BID_NOT_ACCEPTABLE"}`.

## 5. Message for Zeyshan

> The client "Accept Bid" flow needs **no backend change** on our side — `POST /jobs/{job_id}/bids/{bid_id}/accept` (no body, `200` → full `Bid`) is wired and matches the schema; I sent no POST to the live API and only read `openapi.json`. Please document, so we can drop our defensive copy: (1) the real refusals — `403` (not the job's client), `404` (bid/job missing, `bid_id` not in that `job_id`), `409` for a bid that is no longer PENDING or a job that is not `OPEN`/already assigned, and confirm a second call is `409` not `500`; (2) that a successful accept returns `status:"ACCEPTED"` with `accepted_at`/`updated_at` set; (3) exactly what changes on the job (`status`, `assigned_provider_id`, `assigned_at`, `is_bidding_open`, `remaining_bidding_seconds`) and **what happens to the other bids** of that job; (4) whether concurrent accepts are serialised (one `200`, rest `409`); (5) where the ACCEPTED bid appears in `GET /jobs/{id}/bids` and whether `total_bids` still counts it. Also: is there any notification or chat/conversation created on accept (no such endpoint exists in the schema), and does accepting affect the provider's `acceptance_rate`/credibility? Finally, our confirmation copy says the provider is selected immediately and the job is assigned only after payment — please confirm that is still true.

## 6. Not verified / limits

No authenticated request was possible: `.env` holds only Google Maps/Places keys, so endpoints answer `401 {"detail":"Not authenticated"}` — **no real accept response was ever seen**, and ownership, 409s, race behaviour, job mutation, other-bid fate, notifications and backend tests are **unverifiable**. Because no code changed, no new test run was made; the existing `bid.test.ts` (446 assertions) already covers the accept gate (PENDING only, CLIENT only, assigned/cancelled/completed/window-closed/foreign-job none), the price-change safeguard, the failure buckets and the status-only rule, and `bidsAdapter.test.ts` (72) covers decimal-string price/distance parsing. The Accept sheet was **not visually checked** in an emulator — please tap Accept once in your build.

**Nothing was published or deployed; no EAS build or OTA update was run; Vercel untouched; no backend file, branch, migration or git commit was created.**

---

# Provider-side "Withdraw Bid" — check report (2026-11-24)

## 1. Check table (live `openapi.json` + code)

| Item | Verdict | Evidence |
| --- | --- | --- |
| A1 `POST /jobs/{job_id}/bids/{bid_id}/withdraw` | **EXISTS** | `withdraw_bid_api_v1_jobs__job_id__bids__bid_id__withdraw_post`, `security: OAuth2PasswordBearer`, two **integer** path params, **no requestBody**, `200 → BidResponse`, only `200`/`422` documented |
| A2 owner-only (403) · 404 unknown bid/job/mismatch | **UNDOCUMENTED** | not in the schema's responses; backend repo absent → **unverifiable**, no claim made |
| A3 PENDING-only + bidding open, else 409 | **UNDOCUMENTED** | same; only a `BidStatus` enum (`PENDING/ACCEPTED/REJECTED/WITHDRAWN/EXPIRED`) exists. The Swagger 200 example showing `status:"PENDING"` with `withdrawn_at` already set is a placeholder, not behaviour |
| A4 success ⇒ `status: WITHDRAWN`, `withdrawn_at`, `updated_at` | **Partially documented** | `BidResponse` carries `status` → `BidStatus` and `withdrawn_at: date-time|null`; no per-status guarantee is written down |
| A5 second call ⇒ 409, never 500 | **UNDOCUMENTED / unverifiable** | — |
| A6 withdrawn bid excluded from `GET …/bids` + `total_bids`; `/bids/mine` afterwards | **UNDOCUMENTED** | `JobBidsResponse{recommended, other_offers, favourites, total_bids}` has no text about withdrawn rows; `BidStatus` includes `WITHDRAWN`, so a *filter* is an assumption on our side too. `/bids/mine` after withdrawal: **not determinable** (either the withdrawn bid or `404` — both are schema-compatible) |
| A7 side effects (notification, `acceptance_rate`/credibility, re-bid) | **NOT DOCUMENTED** | schema says nothing; no repo, no live write allowed → reported as open questions, not as bugs |
| A8 backend tests | **NOT AVAILABLE** | no backend repo in this workspace |
| B1 `withdrawBid` service + types | **EXISTS & CORRECT** | `services/api.ts`: `withdrawBid(jobId: number, bidId: number)` → `api.post<BidResponse>('/api/v1/jobs/{job}/bids/{bid}/withdraw')`, **no body**, `isValidJobId`/`isValidBidId` guards, no `any` |
| B2 button gating | **EXISTS & CORRECT** | "Withdraw bid" on the provider "Your bid" card, inside `canEditBid(...) || canWithdrawBid(...)`; `canWithdrawBid` = provider role · `status === 'PENDING'` · `isBiddingOpen(job)`; every other state shows its own `jobd_bid_next_*` reason and no action |
| B3 confirm + loading + double-tap | **EXISTS & CORRECT** | `confirmWithdraw` → `AlertModalContext` (fade-in only, `destructive` button), request sent only from that button; `withdrawingBid` disables the button + spinner, and the hook holds a single-flight `withdrawing` ref (second call returns `{ok:false, kind:'busy'}`) |
| B4 refresh + success + resulting state | **EXISTS & CORRECT** | hook adopts the 200, then `invalidateJobList()` + `invalidateJobDetail(jobId)` + re-reads `/bids/mine`; the card re-renders from the server's own `status` (chip "Withdrawn" + `jobd_bid_next_withdrawn`), or the no-bid/window state if the backend answers `404` — no client-side status is written |
| B5 error mapping + i18n | **EXISTS & CORRECT** | `bidWithdrawFailureKey`: 422/400→retry, 409→"no longer withdrawable", 403→not activated, 404→gone, network→"nothing was withdrawn", 5xx→generic; 401 → login redirect in the screen; backend `detail` wins. 11 `jobd_withdraw_*` keys × **en/de/et/lv/lt** (project has no `ru`; German is its 5th) |
| B6 status display from `status` only | **EXISTS & CORRECT** | `lib/bid.bidStatusLabelKey` / `bidStatusNextStepKey` / `bidStatusStamp` switch on `status`; `bidStatusStamp` test asserts a PENDING bid with every timestamp filled (the docs example) renders **no** stamp; the client list filters via `bidsAdapter.adaptStatus` + `isClientVisibleBid` |

**Repos:** mobile app = `Skill-Buddy-App/artifacts/skillbuddy` (branch `round16-wip`; tests `node scripts/run-lib-tests.cjs`, TS `node node_modules/typescript/bin/tsc -p <cfg> --noEmit`). **Backend repo: absent** (no `main.py`/`app/`/`alembic/`/`requirements.txt`/`pyproject.toml`) → nothing to branch, migrate, test or deploy.

## 2. What changed

**No changes needed — no code file was touched.** All eight B items already exist and match the documented contract, so per the decision rule nothing was refactored, rewritten or "improved". A1 (endpoint/params/no body/`200 → BidResponse`) is satisfied as documented. No `docs/backend-patches/withdraw-bid-api.md` was created: the only gaps are documentation of refusal codes, not missing behaviour I can see, and inventing FastAPI code for behaviour I cannot verify would contradict the "don't guess" rule.

**Client Bids screen Accept / Decline — both real, not dummy:** `app/job/[id]/bids.tsx` → `useAcceptBid` → `authApi.acceptBid` = `POST /api/v1/jobs/{job_id}/bids/{bid_id}/accept`; `useRejectBid` → `authApi.rejectBid` = `POST …/bids/{bid_id}/reject` with `BidRejectRequest{reason}`. Endpoints match the names in Swagger exactly.

## 3. Open business questions (current behaviour only)

1. **Client notification on withdraw** — the app listens for the realtime `bid.withdrawn` event (`lib/realtimeEvents.ts`, `hooks/useJobBids.ts`), so *if* the backend emits it the client list updates live; whether it is emitted is **not documented and not verifiable here**.
2. **`acceptance_rate` / credibility after a withdrawal** — no schema text and no repo; the app only renders whatever the backend returns.
3. **Re-bid after withdrawing on the same job** — undefined in the schema. The app does not invent it: after a successful withdraw the screen follows the server (`/bids/mine` still returns the WITHDRAWN bid → withdrawn card; `404` → the normal "Place a bid" gate, which `canProviderSubmitBid` decides from `is_bidding_open`/`status`).

## 4. Remaining backend gaps for Zeyshan (documentation only)

| # | Endpoint | Now | Required |
| --- | --- | --- | --- |
| 1 | `POST /jobs/{id}/bids/{bid_id}/withdraw` | only `200`/`422` documented | document `403` (not your bid) and `404` (unknown bid/job, `bid_id` not in `job_id`) |
| 2 | same | no conflict code documented | document `409` with a code, e.g. `{"detail":"Bid can no longer be withdrawn.","code":"BID_NOT_WITHDRAWABLE"}` for ACCEPTED/REJECTED/EXPIRED/already WITHDRAWN/closed window — and state that a **second call is 409, not 500** |
| 3 | same / `BidResponse` | `status`+`withdrawn_at` exist, no guarantee | state that a successful withdraw returns `status:"WITHDRAWN"` with `withdrawn_at`/`updated_at` set |
| 4 | `GET /jobs/{id}/bids` + `/bids/mine` | nothing about withdrawn rows | state that WITHDRAWN bids are excluded from all three groups and from `total_bids`, and what `/bids/mine` returns afterwards (the withdrawn bid, or `404`) |

Example (gap 2): request `POST /api/v1/jobs/42/bids/77/withdraw` → `409 {"detail":"Bid can no longer be withdrawn.","code":"BID_NOT_WITHDRAWABLE"}`.

## 5. Message for Zeyshan

> The provider "Withdraw Bid" flow needs **no backend change** on our side — `POST /jobs/{job_id}/bids/{bid_id}/withdraw` (no body, `200` → full `Bid`) is wired and matches the schema. I sent no POST to the live API and only read `openapi.json`. Four documentation gaps would let us drop our defensive copy: (1) list the real refusals — `403` (not your bid), `404` (bid/job missing, or `bid_id` not in that `job_id`), `409` for a bid that is no longer PENDING / a closed window, and confirm a second call is `409` rather than `500`; (2) state that a successful withdraw returns `status:"WITHDRAWN"` with `withdrawn_at` and `updated_at` set; (3) state that withdrawn bids are excluded from `GET /jobs/{id}/bids` (all three groups) and from `total_bids`; (4) tell us what `GET /bids/mine` returns after a withdrawal (the withdrawn bid or `404`) — and please answer the three business questions: is the client notified on withdraw (we already handle a `bid.withdrawn` realtime event), does it affect `acceptance_rate`/credibility, and may the provider place a new bid on the same job afterwards?

## 6. Not verified / limits

No authenticated request at all: `.env` holds only Google Maps/Places keys, so every endpoint answers `401 {"detail":"Not authenticated"}` (probed `GET …/bids/mine` → 401) and **no real withdraw response was ever seen**. Ownership, 409, idempotency, list exclusion, side effects and backend tests are **unverifiable** without the backend repo. No code changed, so no new test run was needed; the existing suites already cover the gate, the failure mapping and the "status only" stamp rule (`bid.test.ts`, 446 assertions, and `bidsAdapter.test.ts`, 72). The Withdraw button and its dialog were **not visually checked** in an emulator — please tap through "Your bid" → Withdraw once in your build.

**Nothing was published or deployed; no EAS build or OTA update was run; Vercel untouched; no backend file, branch or migration was created.**

---

# Provider-side "Update Bid" — check report (2026-11-24)

## 1. Check table (live `openapi.json` + code)

| Item | Verdict | Evidence |
| --- | --- | --- |
| A1 `PUT /jobs/{job_id}/bids/{bid_id}` | **EXISTS** | integer path params; body `BidUpdate{offered_price?: number\|string\|null, message?: string≤1000\|null, milestones?: BidMilestoneInput[] (min 1)\|null}`, all optional; `200 → BidResponse`; description: "milestones, when sent, replaces the whole per-day plan; updating a bid removes it from the client's favourites". Only `200`/`422` documented (fast-path proof only) |
| A2 owner-only (403) · A3 PENDING+open (409) · A6 `updated_at`/`total_eta_minutes`/ranking recompute | **UNDOCUMENTED** | Not in the schema's responses, and the backend repo is not in this workspace, so these are **unverifiable** — no claim made |
| A4 `offered_price > 0`, ≤2 decimals, sane max | **EXISTS (incomplete)** | request pattern enforces > 0 and ≤2 decimals; **no maximum** in the schema (`BidCreate`/`BidUpdate`) |
| A5 milestones belong to the job / no dups / atomic replace | **EXISTS (documented)** | `BidMilestoneInput` description: arrival must be one of that milestone's `arrival_options` (inside a booked window, 30-min grid); `eta_minutes` `>0, ≤1440`; PUT description says the list replaces the plan |
| A7 full date-time with timezone / day link | **EXISTS in the response** | `BidMilestoneResponse{milestone_id, sequence, scheduled_date (date), arrival_time (local HH:MM), arrival_at (date-time), eta_minutes, ends_at, message}` — the day link is `sequence`/`scheduled_date`, the timezone stamp is `arrival_at`. Input stays time-only |
| A8 backend tests | **NOT AVAILABLE** | no backend repo in the workspace |
| B1 `updateBid` service + types | **EXISTS & CORRECT** | `services/api.ts` `updateBid(jobId, bidId, body: BidUpdateRequest)` with id guards; `types/index.ts` `BidUpdateRequest` (no `any`) |
| B2 Edit flow | **EXISTS & CORRECT** | `app/job/[id]/bid.tsx` "Edit bid" gated by `canEditBid` (own bid · `PENDING` · window open), opens the same `BidFormFields`/`BidArrivalTimes` prefilled via `bidDraftFromBid` + `arrivalsFromBid`, Save disabled until `hasBidDraftChanged`/`hasBidMessageChanged`, `validateBidPrice` (€5…€99,999, 2 dp) + eta + message + one arrival per day before the request, `savingEdit` + single-flight `saving` ref (double-tap safe), success alert |
| B3 refresh after save | **MISSING (1 line)** | my-bid already refreshed (PUT response adopted, then `/bids/mine` re-read); the job list/detail caches were only invalidated on **create**, not on **edit** → **fixed** |
| B4 error mapping + i18n | **EXISTS & CORRECT** | `bidUpdateErrorKey` 422/400→invalid/notallowed, 409→notallowed, 403→forbidden, 404→notfound, network, 5xx→server; 401 → login redirect in the screen; backend `detail` wins; `jobd_edit_err_*` present in **en/de/et/lv/lt** (the project has no `ru` locale — German is its 5th) |
| B5 display | **EXISTS & CORRECT** | provider card uses `lib/bid.formatBidPrice` (null → row hidden; 15-char guard, so the docs' 600-digit price can't crash), arrivals from `milestones[].sequence` labelled "Day N" (`post_task_n`), status from `status` only; the client-side list keeps its own `lib/bidsAdapter.ts` |

**Repos:** mobile app = `Skill-Buddy-App/artifacts/skillbuddy` (TS check: `node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit`; tests: `node scripts/run-lib-tests.cjs`). **Backend repo: absent** (no `app/`, `alembic/`, `requirements.txt`/`pyproject.toml`).

## 2. What changed

**One file, two lines — nothing else was touched** (no refactor, no rewrite): `hooks/useMyBid.ts` `saveEdit()` now also calls `invalidateJobList()` + `invalidateJobDetail(jobId)` after a successful PUT (it already adopted the 200 and re-read `/bids/mine`). No backend branch/file, no migration, no deploy.

## 3. Remaining backend gaps (documentation only)

| # | Endpoint | Now | Required |
| --- | --- | --- | --- |
| 1 | `PUT /jobs/{id}/bids/{bid_id}` | only `200`/`422` documented | document `403` (not your bid), `404` (bid/job missing, bid not in that job), `409 BID_NOT_EDITABLE` / `BIDDING_CLOSED` (not PENDING / window shut) — `{"detail":"Bid can no longer be edited."}` |
| 2 | `BidUpdate.offered_price` | `>0`, ≤2 dp, **no maximum** | `le=100000` |
| 3 | `BidMilestoneInput.arrival_time` | `format: time` | also accept a full ISO date-time with timezone (keep HH:MM working) |

## 4. Message for Zeyshan

> The provider "Update Bid" flow is wired and matches `BidUpdate` (price / message / per-day milestones, PUT `…/bids/{bid_id}`). I made no backend change and sent no PUT/POST/DELETE to the live API — only `openapi.json` was read, so three things are documentation gaps rather than bugs: (1) list the real failure codes for PUT — 403 (someone else's bid), 404 (bid/job missing, bid not in that job) and 409 `BID_NOT_EDITABLE`/`BIDDING_CLOSED` when the bid is no longer PENDING or the window closed (only 200/422 are documented today); (2) add `le=100000` to `BidUpdate.offered_price` (and `BidCreate`), since the schema has no maximum; (3) optionally accept a full ISO-8601 date-time in `BidMilestoneInput.arrival_time` while keeping `HH:MM` — the response side already gives us `arrival_at`, `sequence` and `scheduled_date`, which is all the app needs for "Day N · date · time".

## 5. Not verified

No authenticated live GET (no credentials configured — every endpoint answers `401 {"detail":"Not authenticated"}`), **no PUT ever sent** (live writes are forbidden; the edit path is covered by unit tests only), backend ownership/409/ranking-recompute behaviour **unverifiable without the repo**, and the full-project `tsc` cannot run on this machine (OOM); the scoped `tsc` over the touched hook is the compile check. I did not open the Edit sheet in an emulator — it was **not visually checked**.

---

# Provider-side "Get My Bid For Job" — end-to-end report

_Report for the provider card/flow. The earlier client-side List Job Bids report follows below._

## 1. Existence check (live `openapi.json`, 2026-11-24)

1. **`GET /api/v1/jobs/{job_id}/bids/mine` — YES.** `job_id` integer path param → `200` `BidResponse` (exactly the fields you listed: `id, job_id, provider{}, offered_price` **string**, `total_eta_minutes, message, milestones[{milestone_id, arrival_time, eta_minutes, message}], status, is_favourite, favourited_at, distance_km` **string|null**, the four component scores + `total_score`, `is_recommended, accepted_at, rejected_at, rejection_reason, withdrawn_at, expired_at, expiry_reason, created_at, updated_at`). Only `200` and `422` are documented — **no 404 in the schema**. The deployed backend answers **no bid → `404 {"detail":"You have not placed a bid on this job."}`** (measured live in an earlier session, recorded in `services/api.ts`); an unknown job id returns the *same* body, so the screen disambiguates with the job detail it already loaded.
2. **`POST /api/v1/jobs/{job_id}/bids` — YES.** Body `BidCreate{offered_price: number|string (>0, ≤2 decimals), message?: string≤1000|null, milestones: BidMilestoneInput[] (min 1)}` → `201` `BidResponse`.
3. **`PUT /api/v1/jobs/{job_id}/bids/{bid_id}` — YES.** Body `BidUpdate{offered_price?, message?, milestones?}` (all optional; `milestones` replaces the whole plan) → `200` `BidResponse`.
4. **`POST /api/v1/jobs/{job_id}/bids/{bid_id}/withdraw` — YES.** No body → `200` `BidResponse` (status `WITHDRAWN`). `BidStatus = PENDING | ACCEPTED | REJECTED | WITHDRAWN | EXPIRED`.
5. **Backend repo — NO.** No `main.py`, `app/`, `alembic/`, `requirements.txt`/`pyproject.toml` anywhere in the workspace, so there was nothing to branch, test or migrate. **Nothing was missing**, so no patch file was needed either.

No authenticated live GET was possible: `.env` holds only Google Maps/Places keys and every endpoint answers `401 {"detail":"Not authenticated"}`. **No write was made.**

## 2. Backend

Nothing implemented — all four endpoints already exist and their schemas match what the app sends. No branch, no migration, no deploy, no Vercel change.

## 3. What is wired in the app

| File | Change in this task |
| --- | --- |
| `hooks/useMyBid.ts` | **+ `withdrawBid(bidId)`** and `withdrawingBid`: single-flight guard, `POST …/withdraw`, card follows the 200's own status, then re-reads `/bids/mine`; drops the jobs-list/detail caches. (Read path, per-account cache, 404→`none`, polling, `saveEdit`/PUT already existed.) |
| `app/job/[id]/bid.tsx` | **+ "Withdraw bid"** next to "Edit bid" on the "Your bid" card, gated by `canWithdrawBid` (own bid, `PENDING`, window open); confirmation is the app's own **fade-in** dialog (`AlertModalContext`, destructive button) before the POST; inline error line under the card with friendly copy; spinner + disabled while in flight. |
| `lib/bid.ts` | **+ `bidWithdrawFailureKey(kind)`** → `jobd_withdraw_err_*` (422/400 retry, 409 "no longer withdrawable", 403 activation, 404 gone, network "nothing was withdrawn", generic). |
| `lib/__tests__/bid.test.ts` | **+9 assertions** for the withdraw failure copy (446/446 total; `canWithdrawBid` gate already covered). |

Already in place from before (unchanged, reused): `services/api.ts` `getMyBid`/`createBid`/`updateBid`/`withdrawBid` (+ id guards, no `any`), `hooks/useMyBid` read path, `hooks/useBidSubmit` (POST), Edit bid sheet (prefilled PUT), `components/BidFormFields`, `components/BidArrivalTimes`, `lib/bid.ts` status/stamp/reason rules, per-day milestone arrivals ("Day N" from `milestones[].sequence`, never "Task N"), `created_at` submitted row, "No message with this offer.", photo-null initial avatar, all `jobd_withdraw_*` strings in **en/de/et/lv/lt**, light+dark theme, 16 px padding and safe-area inset on the sticky footer.

No-bid is a normal state (`myBidLookupFromError` → `none`): no form is shown while the lookup is unanswered, the plain "Place a bid" form is shown only when `none` + window open, and the closed state when the window shut. Internal ranking fields (`*_score`, `total_score`, `is_recommended`, `is_favourite`, `favourited_at`) are never read on the provider side; the status chip comes from `status` only.

## 4. Remaining gaps for the backend

| # | Endpoint | Now | Required |
| --- | --- | --- | --- |
| 1 | `GET /jobs/{id}/bids/mine` | success responses documented; **no 404** | document `404 {"detail":"You have not placed a bid on this job."}` (and that an unknown job id returns the same body), or return `200 null` — the app currently treats 404 as "no bid" |
| 2 | `BidCreate/BidUpdate.offered_price` | `exclusiveMinimum: 0`, ≤2 decimals, **no maximum** | `le=100000` (blocks the 600-digit Swagger example) |
| 3 | `BidMilestoneInput/Response.arrival_time` | `string`, format undocumented | full ISO date-time **with timezone** (`2026-11-24T08:30:00+02:00`) + `day_number` (or `sequence`) so a milestone maps to a job day explicitly |
| 4 | `BidProviderSummary` | `acceptance_rate`, `response_time_avg`, `distance_km` with no unit text | document units (%, minutes vs seconds, km) or add `avg_response_time_seconds: number|null` |
| 5 | `BidProviderSummary.profile_photo_url` | `string` (not nullable in the docs example) | absolute HTTPS URL or `null` (relative/http values are dropped by the app) |

Example (gap 1): `404 {"detail":"You have not placed a bid on this job."}` · Example (gap 3): `"milestones":[{"milestone_id":11,"day_number":1,"arrival_time":"2026-11-24T08:30:00+02:00","eta_minutes":480,"message":null}]`

## 5. Message for Zeyshan (copy-paste)

> Hi Zeyshan — the provider "Get My Bid For Job" flow is now fully wired to the live API: `GET /jobs/{job_id}/bids/mine`, `POST /jobs/{job_id}/bids`, `PUT /jobs/{job_id}/bids/{bid_id}` and `POST /jobs/{job_id}/bids/{bid_id}/withdraw` all exist and match the schemas, so **no backend change is needed to ship it**. Nothing was deployed, no branch was created and no bid was written; I only read `openapi.json`. Five small documentation/validation gaps would make the client simpler: (1) document the 404 "You have not placed a bid on this job." on `/bids/mine` (right now only 200/422 are in the schema and an unknown job id returns the same body) — or return `200 null`; (2) cap `offered_price` at `le=100000`; (3) give `milestones[].arrival_time` an ISO date-time **with timezone** plus `day_number`, so the app can label "Day 1 · Tue 24 Nov · 8:30 AM" without parsing; (4) document the units of `acceptance_rate`, `response_time_avg` and `distance_km` (or add `avg_response_time_seconds`); (5) guarantee `profile_photo_url` is absolute HTTPS or null. Nothing to review in git — say the word if you want me to file them as issues.

## 6. Verification

* **Scoped `tsc` (noEmit) over the changed closure (screen + hook + `lib/bid.ts`, `skipLibCheck`): exit 0.** The full-project `tsc -p tsconfig.json --noEmit` could **not** run on this machine — it aborts with `Fatal process out of memory: Zone` (same environmental memory pressure as the earlier `expo export` OOM), so the untested part is "the whole app still typechecks together".
* `node scripts/run-lib-tests.cjs` → **✓ all 81 lib test files passed** (`bid: 446/446`, `bidsAdapter: 72/72`).
* **Not verified:** an authenticated live GET of the real payload (no credentials — every endpoint is 401), the actual withdraw 200 (a real withdrawal was forbidden), and the bundle (`expo export` OOMs here). I did not open the screen in a browser/emulator, so the new Withdraw button and its dialog were **not visually checked** — please tap through "Your bid" → Withdraw once in your build.
* Nothing was published, no EAS build/update, Vercel untouched.

---

# Bids screen + Provider details sheet — real API integration

## 1. Existence check (from the live `openapi.json`, 2026-11-24)

1. **`GET /api/v1/jobs/{job_id}/bids` — YES.** `job_id` is an integer path param.
   `200 → JobBidsResponse` = `{ job_id, recommended: BidResponse[], other_offers: BidResponse[], favourites: BidResponse[] (default []), total_bids }`.
   `BidResponse` matches the Swagger list exactly (plus `expired_at`, `expiry_reason`, `favourited_at`, `is_favourite`, `eta_minutes`, `created_at`, `updated_at`); `provider.profile_photo_url` is `string|null`.
2. **Actions — ALL EXIST.** `POST …/bids/{bid_id}/accept` (no body → `BidResponse`), `POST …/reject` (`BidRejectRequest{reason?: string≤255|null}` → `BidResponse`), `POST …/favourite` and `DELETE …/favourite` (→ `BidResponse`), `POST /jobs/{job_id}/restart-timer` (no body → `JobActionResponse{message, job}`). **No per-bid restart exists** — restarting is job-level, which is correct.
3. **`GET /api/v1/jobs/{job_id}` (`JobResponse`) returns** `title`, `request_type` (URGENT/REGULAR) + `is_urgent`, `bidding_started_at`, `bidding_ends_at`, `remaining_bidding_seconds`, `timer_restart_count`, `can_restart_timer`, `is_bidding_open`, `timezone`, `milestones[]` (each with `sequence`, `scheduled_date`, `time_slots`, `arrival_options`, `expected_hours`, `note`). **It does NOT return `closes_at`, `server_time`, `restarts_max`, or a `days` key** — those names were not invented.
4. **Backend repo in this workspace — NO.** No `main.py`, `app/`, `alembic/`, `requirements.txt`/`pyproject.toml`. Nothing to branch, run or migrate here.
5. **The app already calls the real endpoints (no dummy bid data existed).** `hooks/useJobBids.ts` → `authApi.listJobBids` (REST + realtime + 30 s safety net), `hooks/useAcceptBid`, `useRejectBid`, `useRestartJobTimer`, `useJobDetail`. `services/api.ts` also wraps create/update/mine/my-bids/withdraw/favourite.

**Live GET:** every endpoint answers `401 {"detail":"Not authenticated"}`; `.env` holds only Google Maps/Places keys, so **no authenticated response could be captured** — shapes/units below come from the schema, not from a real payload. No writes were made.

## 2. Backend

Not applicable (repo unavailable → nothing implemented, no branch, no migration, no deploy).
The missing pieces are specified in **`docs/backend-patches/list-bids-api.md`** (+ the full pack in the same folder) with copy-paste FastAPI code and a message for Zeyshan.

## 3. What is wired in the app

| File | Change |
| --- | --- |
| `lib/bidsAdapter.ts` | **New.** The only place a raw `BidResponse` is turned into UI data: `adaptPrice` (integer cents + label, rejects empty/negative/zero/garbage/`1e600`/`>€100 000`, logs once — no personal data), `formatCents` ("€5" / "€5.50"; "5,50 €" for de/et/lv/lt), `adaptDistance` ("30 m" under 1 km, "1.2 km"; strips leading-zero padding such as `000…0.16`), `adaptAvatarUrl` (absolute HTTPS only, `http`→`https`, relative → null), `adaptStatus`/`adaptStatusLabelKey` (case-tolerant, unknown → UNKNOWN, no label), `adaptBid`, `adaptArrivals` (Day N + minutes + date), `groupBids` (recommended → other → favourites, de-dupe by id, recommended wins), `USE_REAL_BIDS_API = true` |
| `lib/bidsDemo.ts` | **New.** Three demo offers used **only** when the flag is false |
| `components/BidOfferCard.tsx` | Reads price, distance, rating, badges, jobs, photo and avatar initial from the adapter — the same avatar as the sheet |
| `app/job/[id]/bids.tsx` | Provider sheet now uses the adapter for avatar/initial, price, rating, badges, jobs, acceptance (with "no data"), response minutes, distance, status, message; new **Favourites** group (header only when non-empty, de-duped) |
| `hooks/useJobBids.ts` | Returns `favourites`; reads the flag; when false serves the demo response |
| `context/translations/{en,de,et,lv,lt}.ts` | `cbids_favourites_section` |
| `lib/__tests__/bidsAdapter.test.ts` | 72 assertions: normal bid, null photo/message, no milestones, padded distance, huge/invalid/zero/negative price, unknown status, missing optional fields, duplicate ids, empty groups |

## 4. UI element → API field

| UI element | API field | Status |
| --- | --- | --- |
| Job title / Regular–Urgent badge | `JobResponse.title`, `request_type`, `is_urgent` | ✅ real |
| Bids count ("1 bid / N bids") | `JobBidsResponse.total_bids` | ✅ real |
| Countdown | `JobResponse.bidding_ends_at` (+ `remaining_bidding_seconds`) | ⚠️ real deadline, **phone clock** — no `server_time` in the API |
| "Restarts used: N of 3" | `JobResponse.timer_restart_count`; `restarts_max` absent (3 hardcoded) | ⚠️ derived (max constant) |
| Restart timer button | `POST /jobs/{id}/restart-timer`, `can_restart_timer` | ✅ real |
| Recommended block | `recommended[]` (server order, top 3) | ✅ real |
| Other offers + sort chips | `other_offers[]` | ✅ real |
| Favourites block | `favourites[]` + `is_favourite` | ✅ real |
| Provider photo | `provider.profile_photo_url` | ✅ real (⚠️ absolute-HTTPS not guaranteed by schema → normalised, initial fallback) |
| Name / rating / badges / jobs done | `provider.name`, `star_rating`, `badge_count`, `total_jobs_completed` | ✅ real |
| Price | `offered_price` decimal string, EUR | ✅ real (defensive parse) |
| Distance | `distance_km` string | ✅ real (⚠️ km assumed from the field name; no unit field) |
| Acceptance rate | `provider.acceptance_rate` integer | ⚠️ shown as % — **unit undocumented** in the schema |
| Avg response time | `provider.response_time_avg` integer | ⚠️ shown as **minutes** (inferred); cannot be null, so 0 → "No data yet" |
| Per-day arrival rows | `milestones[]` (`sequence`, `scheduled_date`, `arrival_at`) | ✅ real, labelled "Day N" |
| Status | `status` enum (5 values) | ✅ real (state decided from `status` only) |
| Submitted time | `created_at` | ✅ real |
| Message / no message | `message` (`string≤1000|null`) | ✅ real |
| Accept / Decline | `POST …/accept`, `POST …/reject` | ✅ real, confirmation + busy state |
| Ranking fields | `*_score`, `total_score` | ✅ never rendered |

## 5. Remaining backend gaps (→ Zeyshan)

| # | Endpoint | Now | Required |
| --- | --- | --- | --- |
| 1 | `GET /jobs/{id}/bids` | no bidding block | add `bidding: { closes_at, server_time, restarts_used, restarts_max }` + `server_time` |
| 2 | `BidProviderSummary` | `distance_km` string, `acceptance_rate`/`response_time_avg` integers with no descriptions | document units (km, %, minutes) and add `avg_response_time_seconds` (nullable) |
| 3 | `BidCreate.offered_price` | `exclusiveMinimum: 0`, 2 decimals, **no maximum** | `le=100000` (Swagger's 600-digit example becomes impossible) |
| 4 | `JobMilestoneResponse` | `sequence` (no `day_number`) | optional alias `day_number`, and `days[]` on job detail |

Example (gap 1): `{"job_id":42,"bidding":{"closes_at":"2026-11-24T18:00:00+02:00","server_time":"2026-11-24T16:12:03+02:00","restarts_used":1,"restarts_max":3},"server_time":"2026-11-24T16:12:03+02:00"}`

## 6. Verification

* `tsc -p tsconfig.json --noEmit` → **exit 0**.
* `node scripts/run-lib-tests.cjs` → **✓ all 81 lib test files passed** (`bidsAdapter: 72/72`).
* Backend code: **not run** (no repo).
* Authenticated live GET, real units, photo-URL 200: **not verifiable** — no credentials.
* Bundle: **could not be completed on this machine** — `expo export` reached 2478 modules and then died in `hermesc.exe` with `LLVM ERROR: out of memory`; a retry with `--no-bytecode` hit `Fatal process out of memory: Zone` inside Metro. Machine memory pressure, not a code error (the same export succeeded in an earlier session). Please run `expo export` / your release build yourself to confirm the bundle.

**Nothing was published or deployed; no EAS build/update was run; Vercel untouched.**
