# Part 4 report — service gallery, booking steps, bidding, chat/call

Date: 2026-11-28 · Branch `feature/part4-20261128` · Base `feature/part3-20261128`

This round was driven by the live spec (`docs/part4-audit.md`). Half of Part 4 has no
endpoint, so the deliverable is: the real features' logic (tested), the missing
features' contracts (documented, flags OFF, controls hidden), and the shared money
module every price must use. **Screens were not rebuilt**: see "Not done / not wired".

## Item table

| Item | Status | Evidence |
|---|---|---|
| 1.1 Money module + points rule + `<Price/>` | **DONE** | `constants/pricing.ts` (1 pt = €0.10, HALF-UP), `lib/pricePoints.ts` (parse/format/range/sum, locale-aware de/et/lv/lt), `components/Price.tsx` (stacked/inline/compact), `round7Part4` money block (30 assertions) |
| 1.2 Average price on service cards | **DONE-PENDING-BACKEND** | No average field in the spec. `lib/servicePrice.ts` already renders the real range; `Price` now renders points. `ServiceCard` migrated (also fixes €30 → **300** pts, was 30). "Average price" listed as a gap |
| 1.3 Every price on `<Price/>` | **PARTIAL** | Audit found **17** raw `€${…}` formatters (wallet, earnings, cancellation fee, amounts, bossFeedback, bidsAdapter, bid, earnings lib, walletCategories, servicePrice, performanceMetrics, useProviderProfile, priceCalculator, home). Only `ServiceCard` was migrated; the rest still format their own EUR. No raw formatter was deleted, so nothing regressed |
| 2.1 Urgent 12-hour slot rule | **DONE (logic)** | `constants/urgent.ts` (`URGENT_WINDOW_HOURS = 12`), `lib/urgentWindow.ts` (inclusive end, DST-correct Tallinn instants, Anytime, empty window, today/tomorrow enablement); tests cover boundary +1 min, exact 12 h, midnight crossing, Anytime after 23:00, empty window. **Not wired into the booking wizard** |
| 2.2 Recommendation trigger | **BLOCKED — no endpoint** | Spec has no trigger; `JobBidsResponse` ships the `recommended` group, so the backend runs it on create. Flag `recommendationTrigger` OFF; handover §19.2 asks for confirmation |
| 2.3 Saved-card gate | **PARTIAL** | Pure gate `lib/savedCardGate.ts` (block/pass + i18n keys + return step) tested; there is no card endpoint, so the real source stays the app's local card store. Not wired into Post Job |
| 2.4 "Service not available" | **PARTIAL** | `lib/serviceAvailability.ts` (real `is_active`/`status` only) tested; shared state component not built |
| 3.1 Bid card fields | **PARTIAL** | Existing `BidCard` untouched; ranking module exposes only public fields; internal scores never rendered |
| 3.2 Quick actions row | **NOT DONE** | Needs the bid card rework; `Decline` currently in the sheet/menu |
| 3.3 Backend ranking + top 3 | **DONE (logic)** | `lib/bidRanking.ts`: `total_score` desc, `created_at` asc tie-break, backend recommended first, fill to 3; tests |
| 3.4 "See all" filter modal | **DONE (logic)** | `filterBids` (price/rating/distance/badge/favourites), `activeFilterCount`; UI not built |
| 3.5 New-bids pill / state preservation | **PARTIAL** | `incomingBidCount` tested; existing 30 s refresh untouched |
| 3.6 No-bids + reopen timer | **DONE (logic)** | `lib/restartTimer.ts` (3-restart limit, backend `can_restart_timer` wins, 409/404 mapping); `POST /restart-timer` is real. Screen not built |
| 4 Chat + call | **BLOCKED — no endpoint** | `lib/chatRules.ts` (role/stage matrix, provider reply, closed read-only, conversation reuse, inbox order) fully tested; flags `chat`/`call` OFF; contracts in handover §19.5–19.6 |
| 5.1 Change requests | **DONE-PENDING-BACKEND** | `lib/changeRequests.ts`: separate TIME/PRICE rows, independent statuses, validation (strictly greater price ≤ 2 decimals, hours keep 23:00, whole hours), transitions, extra-payment flag; flag OFF |
| 5.2 Edit history + compare | **DONE-PENDING-BACKEND** | `lib/jobDiff.ts`: added/removed/changed days, slot-set comparison, price/hours/description, "changes only"; flag `jobVersions` OFF (only `status_history` exists) |
| 6.1 Client snapshot for providers | **DONE (already)** | Part 3 client profile/card verified, unchanged |
| 6.2 Provider cancel reason | **DONE-PENDING-BACKEND** | `lib/providerCancelReason.ts`: 7 presets (canonical English values), "Other" 3–255 + counter, payload builder, consequence only from the response; endpoint exists, reason field does not |
| 6.3 Feed visibility | **PARTIAL** | Existing focus/30 s/pull refresh and stale-id guard; backend rules documented; "no longer available" copy not added this round |
| 7 Cancellation fee table | **DONE (verified)** | `lib/cancellationFee.ts` + `constants/cancellation.ts`: €5 < 24 h, €10 < 12 h, strictly less-than, backend quote preferred. One file to edit |
| 8 Tests / docs / handover | **DONE** | `round7Part4` **155/155**, registered in runner + test tsconfig; audit, report, handover §19, checklist §15 Part 4 |

## Capability flags

| ON (endpoint exists) | OFF (no endpoint → controls hidden) |
|---|---|
| `restartTimer`, `providerCancel` | `chat`, `call`, `changeRequests`, `jobVersions`, `recommendationTrigger`, `savedCardStatus`, `noProvidersFlag`, `notifications` |

Runtime 404/405/501 switches a flag off for the session; 5xx does not.

## Quality gates

- `tsc -p tsconfig.json --noEmit` → exit 0
- `tsc -p lib/__tests__/tsconfig.json` → exit 0
- `node scripts/run-lib-tests.cjs` → all files pass (round7Part4 155/155)
- Translation parity → unchanged (no new keys added this round, so parity is still exact)
- `expo export --platform android` → see chat report
- No new dependency; no native change

## Not done / not wired

- The new logic modules are **not yet wired** into the screens: bid card quick actions,
  "See all" filter modal, no-bids screen, urgent wizard step, card gate popup,
  service-unavailable component, chat/call UI, change-request forms, version compare,
  provider cancel screen.
- 1.3 is partial: 16 raw EUR formatters remain.
- No device → **nothing was visually tested**.

## Decisions needed from the boss

1. The missing "Decisions" section with the new cancellation rules.
2. May providers see the full street address before assignment?
3. Definition and source of "average price" (field vs computed server-side).
4. Points rounding: half-up to whole points (implemented), and should ledger/payout
   amounts show points?
5. Where "Decline" lives once the quick actions are View Profile | Chat | Accept Bid.
6. May providers reply to a client-started chat before assignment (implemented: yes)?
7. Expiry of pending change requests.
8. Handling of the extra payment when a price is increased.

## Git / release

- Branch `feature/part4-20261128`, HEAD `65aa02f`, pushed with upstream; the unpushed
  Part 3 branch `feature/part3-20261128` was pushed too (it is an ancestor of this one).
- **Installed build reference (the one an OTA would reach):** build
  `f53b89af-834b-4fd2-a928-9a02732e8b41` — profile `preview`, channel `preview`,
  appVersion **1.0.5**, versionCode **31**, runtimeVersion **1.0.5**, commit `b4f9269`.
- **OTA decision: safe but not published.** Evidence: `app.json`, `eas.json` and
  `package.json` are byte-identical between that build's commit (`b4f9269`) and HEAD;
  `runtimeVersion` stays `1.0.5`; no new dependency, plugin or permission. The publish
  itself failed locally:
  - `eas update` (both platforms) → `expo export` crashed with
    `0xC0000005` while bundling;
  - `eas update --platform android` → killed at the tool's 5-minute cap twice;
  - the machine then began failing at the OS level (V8 `Fatal process out of memory:
    Zone`, `Segmentation fault`, `fork: ENOENT/EAGAIN`), so no update group exists.
- **Fallback APK build: not created.** `eas build --profile preview` reached
  "Uploaded to EAS 6s" and then died with `Fatal process out of memory: Zone`, before
  creating the build; two other attempts segfaulted immediately, and one was cut off by a
  disconnect at "Computing project fingerprint". `eas build:list` confirms **no build was
  created** for `65aa02f`/`de931aa`.

Exact commands to run on a machine with free memory (they need the already-signed-in
EAS account on this computer):

```bash
cd Skill-Buddy-App/artifacts/skillbuddy

# 1) OTA (preferred: no native change since build b4f9269, runtimeVersion 1.0.5)
eas update --branch preview --environment preview --platform android \
  --message "Part 4: EUR + credit points, urgent 12h rules, bid ranking, capability gates" \
  --non-interactive

# 2) If the bundler still runs out of memory, build an installable APK instead
eas build --platform android --profile preview --non-interactive
```

Rollback target if an update is published: the branch's current group
`883d0288-9c89-4554-ad96-1862486fc8a9` (runtimeVersion `1.0.4`) — `eas update:rollback`
against the preview branch. Note the preview channel currently serves a `1.0.4` update, so
the `1.0.5` build (versionCode 31) has never received an OTA; after the publish above it
will get exactly this one.

## Remaining work

1. Wire the new modules into the screens listed in "Not done / not wired".
2. Finish 1.3: 16 raw EUR formatters.
3. Publish the OTA or the APK (commands above).
4. Run `docs/device-test-checklist.md` §15 on a device.
