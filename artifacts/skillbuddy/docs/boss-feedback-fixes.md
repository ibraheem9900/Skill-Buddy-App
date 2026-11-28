# Boss feedback round — implementation report

**Date:** 2026-11-25
**App:** SkillBuddy (`com.ibraheem1122.skillbuddy`), Expo SDK app under
`artifacts/skillbuddy`
**Runtime version:** `1.0.4`
**EAS project:** `69424157-1237-431e-bcdc-525512a0fbc6`
**Backend contract:** `https://api.skillbuddy.zeyshan.com/openapi.json` (captured 2026-11-24)

---

## 1. Summary

All eight items are implemented in the app. Six are fully live against the
**current** backend. Two depend on backend fields that do not exist yet and
therefore render in a reduced but honest state until Zeyshan deploys the branch
described in `docs/backend-patches/boss-feedback.md`.

| Item | What the boss asked | Status in the app | Live on today's backend? |
|---|---|---|---|
| **P1-A** | Edit Job: add a Day, delete a Day, renumber, "Day N" not "Task N" | **Implemented** | UI yes, **write blocked** until backend accepts `days[]` |
| **P1-B** | Edit Job must not claim "No changes yet" after a real edit | **Implemented** | Yes |
| **P1-C** | After a rejected bid: explain honestly + allow a new bid | **Implemented** | Copy yes, **new-bid button** appears only when the API returns the decided bid |
| **P1-D** | Edit Address: keyboard must not cover the form | **Implemented** | Yes |
| **P2** | One shared 7-day picker, single selection for one-day jobs | **Implemented** | Yes |
| **P3-A** | Pilot profile menu: move Documents/Certifications into Professional Info, drop My Media | **Implemented** | Yes |
| **P3-B** | Client profile menu: exactly Personal Information / Addresses / Credit Points | **Implemented** | Yes |
| **P3-C** | Profile stat rows (Total Jobs, Active Jobs, Credit Score / Jobs Done, Active Jobs, Monthly Income) | **Implemented** | Total Jobs/Active Jobs/Credit Score yes; **Monthly Income shows €0** until backend sends `monthly_income_cents` |
| **Global** | Multi-day always "Day 1, Day 2…", all text through i18next in 5 locales, keyboard-safe forms, EUR | **Implemented** | Yes |

---

## 2. Item by item

### P1-A — Edit Job: add / delete a day, and "Day N"

**Files**
- `lib/bossFeedback.ts` — `canDeleteDay`, `dayDeleteBlockKey`, `renumberDays`,
  `nextFreeDayKey`, `dayLabel`, `MIN_MULTI_DAYS`
- `app/job/[id]/edit.tsx` — `orderedTasks` (date-sorted), trash icon per Day
  card with a fade-in confirm, "Add day" dashed button

**Rules implemented**
- A **single-day** job has exactly one day; its trash icon is hidden and
  `editday_err_single_day` explains why if it is ever invoked.
- A **multi-day** job can never be reduced below **two** days
  (`editday_err_min_days`).
- Day numbers are **derived from the calendar**, never stored on the phone: add
  a day in the middle or delete one anywhere and the whole list renumbers.
- Labels are always `Day 1`, `Day 2`, … — never "Task N".
- "Add day" takes the first free date in the job's own 7-day window.

**Backend dependency.** The write itself needs `PATCH /jobs/{id}` to accept a
`days[]` delta, which the live schema does not have. Until then the screen
edits its local draft and sending a day delta is refused by the API; the app
surfaces that as an error rather than pretending to save.

### P1-B — "No changes yet" after a real edit

**The bug.** The old screen compared the *payload it had built* with zero, so a
description that the user had typed could be dropped by an intermediate step and
the save handler still said "No changes yet".

**The fix.** `app/job/[id]/edit.tsx` now captures an `initialEdit` snapshot when
the form is prefilled and compares **initial → current**, field by field:
description (trimmed, whitespace collapsed), the days present, and each day's
slot set (order-insensitive), hours (whole numbers, ≥ 1) and note.
`jobEditHasChanges()` in `lib/bossFeedback.ts` owns that decision.

**Verified by** `bossFeedback.test.ts` — including the exact scenario from the
screenshot: description "I have added new details." on an otherwise unchanged
job is a change.

### P1-C — after a rejected bid

**The bug.** The footer said "The client selected another provider." for **every**
rejected bid, even when the client had simply declined and the job was still
open — and there was no way to bid again.

**The fix** (`app/job/[id]/bid.tsx`, `lib/bossFeedback.ts`)
- `bidOutcomeKey(bid, job)` now separates **declined** (`jobd_bid_next_declined`)
  from **selected another provider** (`jobd_bid_next_rejected`), decided by
  `job.assigned_provider_id` — not by the bid status alone.
- `canPlaceNewBid()` offers **"Place a new bid"** when this provider's bid is
  `REJECTED`/`WITHDRAWN`, nobody is assigned, and the bidding window is still
  open. The button prefills the day/arrivals and message from the last bid and
  leaves the price **empty** so the provider re-prices deliberately.
- The new-bid form closes itself as soon as a fresh `PENDING` bid arrives, so
  the screen can never show two competing offers from the same provider.
- When the button is offered, "Back to job" becomes the outlined secondary
  action; when it is not, `newBidBlockKey()` names the reason
  (`jobd_bid_new_closed` / `jobd_bid_new_assigned` / `jobd_bid_new_pending`).
- The client's list and the provider's own view are separated: a provider never
  sees another provider's bid.

**Backend dependency.** The button needs
`GET /jobs/{id}/bids?include_mine=true` so the app can read its own decided bid.
Without it the screen shows the corrected footer and no button — the released
behaviour.

### P1-D — Edit Address with the keyboard open

**Files:** `components/AddressEditorScreen.tsx`, `components/AddressMap.tsx`

- Real `Keyboard` listeners (`keyboardWillShow/Hide` on iOS,
  `keyboardDidShow/Hide` on Android) instead of guessing a height.
- The map collapses from its full height to **150 px** while the keyboard is up,
  so the panel gets the space; it returns to full size on hide.
- The scroll panel is padded by the measured keyboard height and its max height
  drops to 190 px, so the focused field and **Save** stay reachable.
- Focusing a field scrolls it to a fixed offset rather than relying on
  `KeyboardAvoidingView`, which was fighting the modal's own insets.
- The raw coordinate chip (`59.43651, 24.75246`) is gone from `AddressMap`. The
  values stay in state and are still sent to the API — the display-only leak
  the boss flagged is removed.

### P2 — one shared 7-day picker

**Files:** `components/DateStrip.tsx`, `app/job/post.tsx`

- `DateStrip` gained `maxSelectable` and `onSelectionChange`, delegating to
  `toggleDaySelection()`.
- The one-day job form no longer has its own Today/Tomorrow chips: it renders
  the **same** strip as the multi-day path with `maxSelectable={1}`. Tapping a
  day replaces the choice; a single-day job always has exactly one day.
- `app/job/post.tsx` stores the **real** `YYYY-MM-DD` in `oneTimeDateKey`, and
  `buildOneTimeMilestones` now writes that date into `milestones[0]`, so a job
  posted for "in 4 days" no longer reaches the provider as today's date.

### P3-A — pilot profile menu

**File:** `app/(tabs)/profile.tsx`

GENERAL is now: Personal Information · Professional Info · Hidden Jobs ·
Addresses · Reviews to write.

- **Documents** and **Certifications** moved *inside* Professional Info, which
  is now tabbed (`?tab=documents|certifications` also deep-links).
  `app/profile/documents.tsx` exports `DocumentsSection`; the screen, Personal
  Information and Professional Info all render the same component.
  `app/profile/certifications.tsx` gained an `embedded` prop (header hidden, an
  add button rendered in its place).
- **My Media** is removed from the menu; `app/profile/my-media.tsx` is deleted,
  and `app/media/edit.tsx` now falls back to `/(tabs)/profile` instead of the
  removed route.
- Standalone Documents/Certifications rows, the favourites row and the
  "My reviews" row are gone from the menu.

### P3-B — client profile menu

GENERAL is now exactly: **Personal Information · Addresses · Credit Points**.
Clients see the Documents section inside Personal Information (non-provider
roles), so nothing is lost by the shorter menu.

### P3-C — profile stats

**Files:** `app/(tabs)/profile.tsx`, `types/index.ts`, `lib/bossFeedback.ts`

| Role | Row |
|---|---|
| Client | **Total Jobs** · **Active Jobs** · **Credit Score** |
| Pilot | **Jobs Done** · **Active Jobs** · **Monthly Income** |

- A skeleton bar shows while the payload loads — never a row of fake zeros.
- `formatCount()` → `—` when the backend has not answered, `formatCreditScore()`
  → the wallet's total points, `formatMonthlyIncome()` → `€1,250.50` from
  **integer cents**, computed server-side.
- Money is never derived on the phone; the app only formats cents.
- Falls back to `total_completed_jobs` when `total_jobs` is absent, and shows
  `€0` when `monthly_income_cents` is absent.

---

## 3. Text, layout, locales

- **16 new keys** × 5 locales (`en`, `de`, `et`, `lv`, `lt`) — verified present
  exactly once in every file:
  `profile_stat_total_jobs`, `profile_stat_credit_score`,
  `profile_stat_monthly_income`, `editday_add`, `editday_title`,
  `editday_no_dates`, `editday_delete_title`, `editday_delete_msg`,
  `editday_delete_ok`, `editday_err_single_day`, `editday_err_min_days`,
  `jobd_bid_new_cta`, `jobd_bid_next_declined`, `jobd_bid_new_closed`,
  `jobd_bid_new_assigned`, `jobd_bid_new_pending`.
- No hardcoded English was added to the touched screens.
- Existing padding / safe-area / light-dark handling was kept; popups still only
  fade in.
- **Note on "ru":** the repository has **no `ru` locale**. The five shipped
  locales are `en`, `de`, `et`, `lv`, `lt`. All new strings are in all five, so
  any locale the app can actually select is complete. Adding a sixth (`ru`)
  would be a new translation effort, not a bug fix — flagged, not done.

---

## 4. What is only active after Zeyshan deploys the branch

| Feature | Today | After deploy |
|---|---|---|
| Add / delete a Day in Edit Job | local draft only, write refused | works atomically |
| Day note write (≤ 500) | read-only | writable |
| "Place a new bid" button | hidden | appears after a rejection |
| Monthly Income stat | `€0` | real net cents |
| Total Jobs stat | falls back to `total_completed_jobs` | exact count |
| One-day job date | sent, server derives `scheduled_at` | fully honoured |

Nothing above throws or blocks the screen: every path degrades to the previous
released behaviour. The patch, its migrations, its pytest suites and a ready-to-
send message for Zeyshan are in `docs/backend-patches/boss-feedback.md`.

---

## 5. Findings the boss asked about (report only — not changed)

### 5.1 Edit Job "repost" behaviour

The app's "edit" is **not** a true edit today. `lib/repostJob.ts` /
`hooks/useRepostJob.ts` implement **"edit = repost"**:

1. a **new** job is created from the edited draft;
2. the new job is published;
3. the **old** job is then cancelled;
4. because `PATCH /jobs/{id}` has no milestones field, the milestones are
   PATCHed onto the new job afterwards.

Consequences: the job gets a **new id** (links, bids and chat history under the
old id stop being relevant), the old job is cancelled rather than updated, and
any step failing between 1 and 3 leaves the client with two jobs. This round did
not change that flow — it fixed the *dirty check* in front of it (P1-B) and the
*day model* inside it (P1-A). Making it a real in-place edit is exactly the
`days[]` patch in `docs/backend-patches/boss-feedback.md` §2.

### 5.2 Profile avatar — why the pilot shows "Z"

Both roles render the **same** field, `user?.profile_picture`, from the **same**
component. The screenshot's "Z" is not a different field and not a missing
fallback: that account simply has **no** `profile_picture`, so the initials
avatar renders. There is nothing to fix here; if the boss wants a photo for that
account it has to be uploaded (or the backend has to populate the field).

### 5.3 Entry points intentionally lost by P3-A / P3-B

These were removed because the boss's new menus exclude them. **Data and
components are intact** — only the menu rows are gone:

- Client **My Favorites** — the list screen `/profile/favorites` is no longer
  reachable from the menu. The favourites data, the hook and the heart toggle on
  job cards all still work.
- Client: Hidden Jobs, My Media, My Reviews, Reviews to write, Professional Info.
- Pilot: standalone Documents, standalone Certifications, My Media, My Reviews,
  Favourites.

If any of these should stay reachable, the cheapest fix is a single row under
"Other" — say the word and it is one line each.

---

## 6. Verification — what was actually run

| Check | Command | Result |
|---|---|---|
| Scoped typecheck of every touched file | `node node_modules/typescript/bin/tsc -p tsconfig.bosscheck.json` | **exit 0**, no errors |
| New rules module | `node lib/__tests__/.out/lib/__tests__/bossFeedback.test.js` | **89/89 assertions** |
| Whole lib suite | `node scripts/run-lib-tests.cjs` | **all 82 test files passed** |
| New i18n keys present in all 5 locales | `grep -c` per key per locale | 16/16 × 5, each exactly once |
| Backend contract | live `openapi.json`, captured 2026-11-24 | used as the source of truth for every guard |

`tsconfig.bosscheck.json` is a temporary file listing only the files this round
touched (the full-project `tsc` aborts with `Fatal process out of memory`);
it is deleted after the check.

### What could **not** be verified here

- **No authenticated live request.** The workspace `.env` holds only the Google
  Maps keys; there is no account token, so the live API answers
  `401 {"detail":"Not authenticated"}`. No write was ever sent to the live API —
  per the brief, write paths were only exercised through the pure unit tests.
- **No backend repo in the workspace** → ownership checks, 409 semantics,
  idempotency, ordering and score computation are stated as required behaviour
  in the patch document, not proven.
- **No device run.** Nothing was tapped on a phone in this session; the visual
  result of P1-D (keyboard), P2 (strip) and P3 (menus) should be eyeballed on a
  device after the update lands.
- A plain `expo export` crashes `hermesc.exe` on this 8 GB machine when Metro's
  workers are still holding memory. It does **not** fail with a single worker
  (see §7) — the workaround is recorded there.

---

## 7. Delivery — EAS Update, **PUBLISHED**

**Path: EAS Update (OTA).** No native module, permission or plugin was added this
round — `react-native-keyboard-controller` was already a dependency and already
used — so the `1.0.4` runtime version is unchanged and an OTA is valid for the
installed APK. No new APK is needed.

| | |
|---|---|
| **Update group ID** | `0f767f2f-12fc-44ca-8a1f-5eecfc290c73` |
| **Update ID** | `01a2119a-441c-7d44-b631-60919f62d1f0` |
| **Branch / channel** | `preview` / `preview` |
| **Runtime version** | `1.0.4` |
| **Platform** | android |
| **Published at** | 2026-11-25T07:27:32Z by `ibraheem1122` |
| **Permalink** | https://u.expo.dev/update/01a2119a-441c-7d44-b631-60919f62d1f0 |

Confirmed as the **head of the `preview` branch** with `eas update:list --branch
preview` (it sits above the two `UI/UX fixes` updates from 2 days ago). The
channel is the one the installed APK was built for (`buildProfile: preview`,
`updateChannel.name: "preview"`, runtime `1.0.4`, app version `1.0.2`, build 31).

### How the `hermesc.exe` crash was worked around

A plain `eas update` crashed the Hermes compiler:

```
hermesc.exe ... exited with non-zero code: 3221225477   (0xC0000005)
```

That is a memory problem, not a broken toolchain. Proven by running `hermesc`
by hand on the real 6.26 MB bundle with Metro gone: it compiled the whole thing
in **42 s, exit 0** (6.66 MB of bytecode). It only dies when it competes with
Metro's parallel workers on this 8 GB machine.

So the publish was split into the two steps EAS exposes for exactly this case —
`--skip-bundler` and `--input-dir`:

```bash
cd artifacts/skillbuddy

# 1. export with ONE Metro worker and Android only — hermesc then has the RAM
node node_modules/expo/bin/cli export --platform android --output-dir dist \
  --dump-assetmap --max-workers 1

# 2. publish the existing export instead of re-bundling
npx eas-cli update --channel preview --environment preview \
  --skip-bundler --input-dir dist --non-interactive \
  --message "Boss feedback: day edit, new bid after rejection, keyboard-safe address, shared date strip, profile menus and stats"
```

Output of step 1: `_expo/static/js/android/entry-3b03b8cb0d45c064dbfdad9d4539ec81.hbc`
(8.1 MB), 56 Android assets, `metadata.json` + `assetmap.json`. Output of step 2:
`✔ Published!` with the group ID above.

> The same two commands are the supported way to publish this project from any
> low-memory machine. On a 16 GB machine or the Replit workspace the single
> `npx eas-cli update --channel preview --environment preview -m "…"` also works.

### What the user does

**Close the app completely and reopen it twice.** The first reopen downloads the
bundle in the background, the second one runs it. No new APK, no store update.

> A note on the version string: `app.json` still says `1.0.2` while the runtime
> version is `1.0.4`. That is unchanged from the previous publish and is correct
> — the runtime version is what the OTA targets, and it matches the installed
> build. Do not bump either without a new native build.
