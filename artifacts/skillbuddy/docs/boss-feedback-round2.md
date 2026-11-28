# Boss feedback — round 2

Date: 2026-11-27 · Branch: `round16-wip` (app workspace) · Backend:
**not present in this workspace** → patch document only
(`docs/backend-patches/boss-feedback-round2.md`).

Every claim below is backed by the file/test named next to it. Nothing was
tested against the live API with a write request; the only live calls were GETs
(the OpenAPI document).

---

## Status per item

### 1. Client profile stats — IMPLEMENTED

* `app/(tabs)/profile.tsx` — the client row is **Total Jobs / Active Jobs /
  Credit Score**; "Total Spent" is gone. The credit value is the SAME
  `GET /api/v1/wallet/credits` balance the Credit Points row shows, formatted by
  `formatCreditScore` (0 when none, "—" while loading/failed).
* Total Jobs reads `ClientProfileResponse.total_jobs` and falls back to
  `total_completed_jobs` until the field is deployed (`lib/bossFeedback.formatCount`).
* Skeleton while the request is in flight, "—" on missing data, no crash on null.
* i18n keys already existed (`profile_stat_total_jobs`, `profile_stat_credit_score`).
* Tests: `lib/__tests__/bossFeedback.test.ts` (formatting), full suite green.
* Backend gap: `total_jobs` does not exist in the live schema → patch §1.

### 2. Pilot home = client home layout — IMPLEMENTED

**What differed before this change.** The Pilot saw the CLIENT home verbatim:
the title "What service do you need today?" and the client's **Popular
Services** cards (Accountant, Babysitter, Bike Repair …), while the client-only
data widgets (activity summary, recent bookings, banners, special offers) were
hidden by `activeRole === 'CLIENT'`. So the Pilot's home was the client layout
minus its data and plus client service offers — the exact mix the boss rejected.

**What was built.**
* `components/HomeScreenLayout.tsx` — the whole screen chrome, once: green
  rounded header (logo, bell + unread dot, location selector, search bar +
  filter button), the dark-theme glow, the scroll container, pull-to-refresh and
  the bottom safe-area + tab-bar padding.
* `components/HomeOfferCard.tsx` — ONE card component for both offers lists
  (85×85 thumbnail/icon, category chip, two-line title/description, bold price,
  optional meta line) so the two roles cannot drift visually.
* `app/(tabs)/index.tsx` — one JSX tree for both roles. `isProvider` switches
  only: the page heading, the offers title, the offers data (services vs job
  offers), the offers empty state, and the destination of "See all", the search
  button and the category tiles.
* `lib/homeLayout.ts` — `HOME_SECTIONS` / `homeSectionsFor()` prove both roles
  render the same eight sections in the same order; `offersConfigFor()` is the
  only per-role config.
* Tests: `lib/__tests__/round2Home.test.ts` — 18/18 assertions (same order for
  both roles, only the offers slot differs, pilot See-all → Jobs tab).

**Pilot-only widgets kept.** The current Pilot home had **no** pilot-only widget
(no availability, earnings or stats card on Home — those live on Profile/Jobs),
so none had to be moved into the offers slot. The pilot offers slot now shows
the live job feed instead.

**Job-offers endpoint used:** `GET /api/v1/providers/me/nearby-jobs`
(the existing provider feed, through `hooks/useNearbyJobs`, enabled only for a
provider session). The response has no budget field — the card shows
`final_price` when the detail merge supplies it, otherwise the bidding deadline
and distance. No endpoint was invented.

**Gap:** search/filter for the pilot open the Jobs feed (`/(tabs)/jobs`), where
the feed's own sort/filter sheets live; `GET /providers/me/nearby-jobs` accepts
service/radius query params but not a free-text search, so there is no server
search to wire yet. Reported, not faked.

### 3. Job details back button — IMPLEMENTED (root cause found)

**Root cause.** The button called `router.back()` unconditionally. Two normal
entry paths leave NO history entry:
1. publishing a job ends with ``router.replace(`/job/${jobId}`)``
   (`app/job/post.tsx:1139`), and `replace` creates no back entry;
2. a notification/deep link opens the job as the first screen.
In both cases `back()` is a silent no-op, which is exactly "tapping the back
button does nothing". `hitSlop` was also 8 dp (below the required 12).

**Fix.** `components/BackButton.tsx` now uses the tested rule in
`lib/backNavigation.ts`: `router.canGoBack() === true` → `router.back()`,
otherwise `router.replace('/(tabs)/jobs')`. Hit target: 40 dp circle + 12 dp
hitSlop + `pressRetentionOffset`. Job Details also registers the Android
hardware/gesture back with the SAME rule (`app/job/[id].tsx`, `BackHandler`
effect), so both paths behave identically. Every screen that uses the shared
`BackButton` inherits the fix.
* Tests: `lib/__tests__/round2Navigation.test.ts` (history / no-history /
  unknown navigator).

### 4. Expected-hours +/− flicker — IMPLEMENTED (root cause found)

**Root cause.** The control was hand-built three times. In `TaskEditSheet` the
number shown was the raw `hours` state while `disabled` was computed from a
separately derived `clamped` value; the buttons were 16 px icons with no
hitSlop and no `onPressOut` reset. A value that had been clamped by a slot
change therefore displayed one number and disabled the other state — e.g.
"11" on screen with a disabled "+" although the 8–11 AM cap is 15 — and icon
taps were easy to miss.

**Fix.** `components/HoursStepper.tsx` + `lib/hoursStepper.ts`:
functional updates, a ref that updates the instant a step is applied (no dropped
or double taps), `clampHoursValue` used for BOTH the number and the button
states, 44×44 targets with 10 dp hitSlop, long-press repeat at 400 ms then every
120 ms cleared on release/unmount, + disabled only at the maximum and − only at
1. Used by the single-day step, the multi-day task card and the Edit Day sheet.
* Tests: `lib/__tests__/round2Hours.test.ts` — clamping, 100 rapid taps, a
  changing maximum, hold timing (54/54 assertions).

### 5. Expected hours fit inside the slots (23:00 rule) — IMPLEMENTED

* One home for the numbers: `lib/timeSlots.DAY_END_MINUTES = 23*60` and
  `lib/hoursFit.ts` (`maxHoursForSlots`, `lastArrivalFor`, `arrivalWindow`,
  `arrivalViolation`, `hasValidArrival`).
* Client maximum = 23:00 − start of the LATEST selected slot. The wizard
  (`lib/postWizard.hoursCapOfSlots`, used by single-day, multi-day and Edit Job)
  and the Edit Day sheet (`TaskEditSheet`) already used this; the stepper now
  enforces it on every tap.
| selected slot(s) | max hours |
|---|---|
| 8–11 AM | 15 |
| 11 AM–2 PM | 12 |
| 2–5 PM | 9 |
| 5–8 PM | 6 |
| 8–11 PM | 3 |
| Anytime (8 AM–11 PM) | 15 |
| 8–11 AM + 8–11 PM | 3 |
* Clamp + notice when a new slot lowers the maximum (existing
  `post_hours_lowered`: "Your start leaves less time before {time}, so the hours
  were lowered to {n}.").
* Helper text: "Work must finish by 11:00 PM" (`post_hours_finish_by`) and
  "Providers can arrive between …" (`post_arrive_between`).
* Provider side: `components/BidArrivalTimes.tsx` now hides arrivals where
  `arrival + expected hours > 23:00` and arrivals already past today, and prints
  the allowed range + duration (`jobd_bid_arrival_fit`); when no arrival is left
  it says so (`jobd_bid_arrival_none`) and submit stays blocked by the existing
  missing-arrival rule.
* Existing violating jobs: all display code clamps only on edit; nothing throws.
* Tests: `round2Hours.test.ts` (the whole table + arrival rules).

### 6. Urgent vs regular single-day dates — IMPLEMENTED

* `lib/dateSelection.ts` decides the control: urgent single-day → Today /
  Tomorrow buttons; regular single-day → the seven-day strip with
  `maxSelectable={1}`; multi-day unchanged.
* `app/job/post.tsx`: the urgent pair, the hint, and an effect that moves a
  farther date to today when the job becomes urgent.
* `components/DateStrip.tsx` gained `showCount` and `showStatusDot`; in
  single-select mode the "needs a time" dot is drawn only under the selected
  day, and the "1 of 7 days selected" line is gone from the single-day step.
* "Already started" slots still come from `TimeChoices`/`lib/jobBooking`.
* Tests: `round2Navigation.test.ts` (mode switch, today/tomorrow, 7-day window).

### 7. Cancel Job predefined reasons — IMPLEMENTED

* `lib/cancelReasons.ts` holds the eight reasons in the boss's order, the
  canonical ENGLISH label sent on the wire, the "Other" rule (3–255 trimmed) and
  the payload builder.
* `app/job/[id]/cancel.tsx` is now a single-select radio list; "Other" reveals
  the text area with a 0/255 counter; the red button is disabled until a valid
  reason exists; notes stay optional; the warning card and post-cancel
  navigation/error handling are unchanged.
* No `reason_code` is sent: `JobCancelRequest` has no such field.
* Tests: `round2CancelReputation.test.ts` — 48/48 (gating, Other text, English
  labels, payload).

**Cancellation fee — finding (report only, not changed).** The backend DOES
offer a preview: `GET /api/v1/jobs/{job_id}/cancellation-quote` →
`CancellationQuoteResponse` with `charge_type`, `amount`, `held_amount`,
`refund_amount`, `manual_refund`, `amount_due` and `requires_acknowledgement`.
`JobCancelRequest` also has `acknowledge_fee` (default false). So the fee could
be shown before confirmation by calling the quote endpoint; today the screen
still only promises the fee and the app sends no `acknowledge_fee`.

### 8. Pilot reputation card — IMPLEMENTED

* `components/ReputationCard.tsx` sits directly under the stats card on the
  Pilot profile only: Rating (star + 4.8 + review count), Badges (icon + count +
  tier when provided), Credibility (shield + score), same card styling, skeleton
  while loading, fade-in explanation sheet on tap.
* Data: `GET /api/v1/providers/profile` → `star_rating`, `total_reviews`,
  `badge_count`, `credibility_score`; `lib/reputation.ts` formats them and never
  invents a value ("No rating yet", "—").
* **Scale finding:** `star_rating` is a `number` on a 0–5 star scale (4.8 is a
  real bids value); `credibility_score` is an `integer` with no documented upper
  bound and is displayed exactly as sent; `badge_tier` does **not** exist in the
  live schema, so the card omits the tier until the patch is deployed.
* Tests: `round2CancelReputation.test.ts` (rating/badges/credibility/null cases).

---

## Global rules

* **"Day 1, Day 2…"** — unchanged from the previous round (`lib/bossFeedback.dayLabel`).
* **i18n** — 36 new keys in each of the five locales the repo ships: `en`, `de`,
  `et`, `lv`, `lt`. **There is no `ru` locale in this repository** (the app has
  never shipped one); adding a sixth language would mean translating the entire
  ~2,700-key dictionary, so it is reported as a gap rather than half-done. The
  parity test `lib/__tests__/translations.test.ts` passes for all five.
* Theme, padding, safe-area insets, fade-only sheets and keyboard safety are
  preserved; the new sheet is a fade `Modal`; all new inputs sit in the existing
  keyboard-aware scrollers.
* Dummy-data path (`USE_REAL_BIDS_API`) untouched; amounts stay EUR.
* Backward compatibility: no API field was removed or renamed; every new read
  tolerates null/absent values.

---

## Backend

* Backend branch: **not created** — the FastAPI repository is not in this
  workspace. Patch file: `docs/backend-patches/boss-feedback-round2.md`
  (branch name for Zeyshan: `feature/boss-feedback-round2`).
* App features only fully active after that branch is deployed:
  1. Client "Total Jobs" (until then: completed jobs),
  2. the badge tier name on the reputation card,
  3. server-side enforcement of the 23:00 hours/arrival rules and the
     urgent/regular date windows (the app already prevents the invalid values),
  4. nothing else — the reputation card, credit score, cancel reasons and the
     pilot job offers all work against the current live API.
* Remaining backend gaps (endpoint · current vs required · example):

| Endpoint | Current | Required | Example |
|---|---|---|---|
| `GET /api/v1/clients/profile` | no all-jobs count | `total_jobs` excluding drafts/deleted | `"total_jobs": 12` |
| `GET /api/v1/providers/profile` | no tier name | `badge_tier` nullable | `"badge_tier": "Gold"` |
| `POST /api/v1/jobs` / milestones | no 23:00 cap | 422 `HOURS_EXCEED_SLOT_CAPACITY` | `{"detail":{"code":"HOURS_EXCEED_SLOT_CAPACITY"}}` |
| `POST/PATCH /bids` | arrival presence only | inside slot, before 23:00, later than now today | `{"detail":{"code":"ARRIVAL_OUTSIDE_SLOT"}}` |
| `POST /api/v1/jobs` | date window loose | urgent ≤ tomorrow, regular ≤ 7 days | `{"detail":{"code":"URGENT_DATE_TOO_FAR"}}` |

A ready-to-copy message for Zeyshan is at the end of the patch document.

---

## Verification checklist (acceptance points)

| # | Acceptance point | Where | Result |
|---|---|---|---|
| 1 | Total Jobs / Active Jobs / Credit Score labels + values | `app/(tabs)/profile.tsx` stats array | code + tsc |
| 1 | Skeleton / "—" / null-safe | same file, `statsLoading`, `formatCreditScore` | code |
| 2 | One shared layout for both roles | `components/HomeScreenLayout.tsx`, `app/(tabs)/index.tsx` | code + `round2Home` test |
| 2 | Only offers slot differs | `lib/homeLayout.ts` | 18/18 test |
| 2 | Pilot sees jobs, never client services | `app/(tabs)/index.tsx` `isProvider` offers branch | code |
| 3 | First tap always responds, hitSlop ≥ 12 | `components/BackButton.tsx` | code + `round2Navigation` |
| 3 | Android hardware back same rule | `app/job/[id].tsx` BackHandler effect | code |
| 4 | + disabled only at max / − only at 1 | `lib/hoursStepper.canStepHours` | 54/54 test |
| 4 | 44×44 + hitSlop + repeat 400/120 + cleanup | `components/HoursStepper.tsx` | code + test |
| 5 | Slot → max-hours table | `lib/hoursFit.maxHoursForSlots` | test |
| 5 | Clamp + notice on slot change | `lib/postWizard.hoursCapOfSlots`, wizard effect | existing tests + tsc |
| 5 | Arrival inside slot + before 23:00 + today | `components/BidArrivalTimes.tsx`, `lib/hoursFit.arrivalViolation` | test + code |
| 6 | Urgent = Today/Tomorrow only | `app/job/post.tsx` `scheduleMode` branch | code + test |
| 6 | Regular = single-select strip, no count, dot only selected | `components/DateStrip.tsx`, `app/job/post.tsx` | code |
| 7 | Eight reasons, Other reveals text, disabled submit | `app/job/[id]/cancel.tsx`, `lib/cancelReasons.ts` | 48/48 test |
| 7 | English canonical label on the wire | `resolveCancelReasonPayload` | test |
| 8 | Reputation card under stats, pilot only | `app/(tabs)/profile.tsx`, `components/ReputationCard.tsx` | code + test |
| 8 | Honest empty states, no fake values | `lib/reputation.buildReputationView` | test |

Checks run: `tsc --noEmit -p tsconfig.json` → exit 0;
`node scripts/run-lib-tests.cjs` → **86/86 test files passed**; Android bundle
export (below). Lint: the project has no configured lint script; tsc is the
static check.

**Not checked:** no physical device/emulator was available, so the rendered
pixels (both Home screens, the reputation sheet, the cancel list, the steppers)
were not eyeballed. Write operations were never sent to the live API.

---

## Delivery

All changes are JS/TS only — no native dependency, no `app.json`/manifest/
plugin/permission/runtimeVersion change — so an EAS Update reaches the installed
APK. `runtimeVersion` is `1.0.4`, channel `preview`, which is the channel the
installed preview APK uses (`eas.json`, `app.json`).

**Bundle built with** (Hermes bytecode 8.1 MB):

```
node node_modules/expo/bin/cli export --platform android --output-dir dist --dump-assetmap --no-minify --max-workers 1
```

(The first run without `--no-minify` crashed `hermesc.exe` with 0xC0000005 on
this Windows machine — a compiler crash, not a code error; `--no-minify` produced
the same Hermes bytecode successfully.)

**Published with:**

```
node <eas-cli> update --channel preview --environment preview --skip-bundler \
  --input-dir dist --non-interactive \
  --message "Boss round 2: shared home layout, 23:00 hours + arrival rules, urgent/regular dates, cancel reasons, pilot reputation"
```

| | |
|---|---|
| Update group ID (served) | `883d0288-9c89-4554-ad96-1862486fc8a9` |
| Android update ID | `01a21a12-95ba-7097-9d77-51bd8a619257` |
| Branch / channel | `preview` / `preview` |
| Runtime version | `1.0.4` (matches the installed APK) |
| Platforms | android |
| Dashboard | https://expo.dev/accounts/ibraheem1122/projects/skillbuddy/updates/883d0288-9c89-4554-ad96-1862486fc8a9 |

A retried publish left a second, byte-identical update on the same branch
(`559c7f40-ee41-4760-9bdc-fbb17bc5a9c3`, Android update
`01a21a12-1a7e-758c-ad8c-56fb1d19604f`) — same bundle, same message, same
runtime. The newest group (`883d0288…`) is the one the app receives; the older
duplicate is harmless and was left in place rather than deleting an update that
a device may already have fetched.

**How to get it:** no APK install. Close the app completely and reopen it twice
(the first launch downloads, the second applies). To speed it up: force-stop
SkillBuddy, reopen, wait for the download, then open again. The Profile screen's
build line shows the running update id and `preview · 1.0.4`.

Config check before publishing: `app.json` still has
`android.package = com.ibraheem1122.skillbuddy`, `runtimeVersion 1.0.4`, the
expo-updates URL and the EAS project id; the Google Maps key is still injected by
`app.config.js` from the environment (the publish log confirms
`EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY` was loaded for the `preview` environment).
No Vercel configuration was touched.

**Not verified:** the app was not launched on a device/emulator, so the rendered
screens and the OTA hand-off on the phone are unverified; the bundle compiled and
published, which proves the JS graph is valid, not that it looks right.
