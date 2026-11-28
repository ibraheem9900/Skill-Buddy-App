# Part 1 handover — "Missing Components Part 1"

Date: 2026-11-27. **Nothing was published or deployed**: no `eas update`, no
`eas build`, no backend deploy, Vercel untouched. The live API received no write
request during this work.

## Status of the 19 items

| # | Item | Status |
|---|---|---|
| 3 | Live residence-permit camera (front + back, no gallery) | **IMPLEMENTED** — `app/kyc/capture-permit.tsx`, consent + two-step card guide, `captured_via=live_camera`, per-side upload with fallback to the existing both-sides endpoint |
| 4 | Face video capture (consent, oval, countdown, 3 s auto-stop) | **IMPLEMENTED** (capture only) — `app/kyc/capture-face.tsx`, `lib/faceCapture.ts`. No liveness/face match (deferred, see readiness doc) |
| 6 | Primary/secondary skill + optional certification (pilot) | **BLOCKED** — backend has no primary/secondary fields and the UI would be cosmetic; contract + tests are in `docs/backend-patches/part1.md` §4. Existing skill list and certification upload untouched |
| 7 | "Join as SkillBuddy Pilot" on client Home | **PARTIAL** — card + visibility rule implemented (`components/JoinPilotCard.tsx`, `lib/joinPilot.ts`) and it opens the existing provider application form (`/profile/create-provider`). The form is not yet a documents/face stepper |
| 9 | Profile status chip + sheet (per role) | **IMPLEMENTED** — `components/VerificationStatusChip.tsx`, `hooks/useKycStatus.ts`, shown on both profiles; defaults to Pending until the endpoint exists |
| 8 | Missing-documents banner before post/bid | **PARTIAL** — config, gate logic, banner component and tests exist; the banner is not yet placed on the Post-a-Job and Place-Bid screens |
| 18 | Legal pages with placeholders | **IMPLEMENTED** — `content/legal/{en,et,lv,lt,de}.ts`, `app/profile/legal.tsx`, versions in `config/legal.ts` |
| 17 | T&C consent at signup + record | **IMPLEMENTED (app)** — required checkbox with links, button disabled until ticked, `POST /users/consent` best-effort; storage is in the backend patch |
| 15/16 | Settings: About Us + Privacy at the bottom | **IMPLEMENTED** — `app/profile/settings.tsx`, `app/profile/about.tsx` |
| 19 | Contact Support (both roles) | **IMPLEMENTED (app)** — `app/profile/contact-support.tsx` with topics, 10–2000 counter, optional screenshot, confirmation with ticket id; tickets need the backend endpoint |
| 13/14 | Safety & Help + SOS on the Main Menu | **IMPLEMENTED** — `app/profile/safety.tsx`, `components/SosButton.tsx`, SOS also pinned at the top of the profile menu. Confirmation before `tel:112`, friendly failure |
| 12 | Client public profile before bidding | **BLOCKED** — live API has no client public endpoint (providers only). Endpoint contract in the patch §6; no UI was faked |
| 10 | Payout IBAN (encrypted, masked) | **IMPLEMENTED (app)** — `app/profile/payout.tsx`, `lib/iban.ts` (mod-97, country lengths, mask). Encryption at rest is backend work |
| 11 | Shared masked card display | **PARTIAL** — `lib/cardDisplay.ts` + `components/MaskedCard.tsx` + tests added; the existing payment screens already store/show brand+last4 only and were not refactored to the new component |
| 14b | Performance screen (pilot) | **IMPLEMENTED** — `app/profile/performance.tsx`, `lib/performanceMetrics.ts`; on-time and cancellation rate show "—" (no data on the server) |
| 1 | Welcome banner | **IMPLEMENTED** — `components/HomeWelcomeBanner.tsx`, `hooks/useWelcomeSeen.ts` (secure storage per user), shown once, dismissed forever |
| 2 | Floating reminders banner | **NOT IMPLEMENTED** — priority queue is implemented and tested (`lib/reminderBanners.ts`), but the appointment/payment banner is not wired to the tabs. Sources exist (`useClientBookings`, payments), no `/me/reminders` endpoint |
| 5 | Captcha at signup | **DEFERRED** — `docs/part2-readiness.md` |
| 6b | Google sign-up | **DEFERRED** — readiness doc |
| 6c | Apple sign-up | **DEFERRED** — readiness doc |
| 4b | Automatic liveness | **DEFERRED** — readiness doc |

### Audit findings

* **Main Menu** = the Profile tab's GENERAL list (both roles). There is no
  drawer in this app.
* **Pilot "requirement form"** = `app/profile/create-provider.tsx` (provider
  profile creation). Linked from the new Home card; not re-built.
* **Admin review** = none in the app and no admin API client; the backend patch
  adds an admin-only PATCH for verification status.
* **Documents** were captured from the **gallery** before this task; the flow now
  opens the live camera and offers no gallery option (asserted by a test that
  scans the capture screen's source).

## New native dependency / permission (decides Part 2: OTA vs APK)

| Change | Why | Consequence |
|---|---|---|
| `expo-camera` ~57.0.6 added to `package.json` | custom full-screen ID camera (item 3) and the 3-second self-stopping face video (item 4); `expo-image-picker` cannot do either | **NEW NATIVE MODULE → a new EAS Android build is required in Part 2. An OTA will not reach the installed APK** |
| `app.json` plugin `["expo-camera", { cameraPermission: "…" }]` | Android CAMERA permission + iOS usage string generated at build time | included in that new build |

Nothing else native was added; `expo-image-picker`, `expo-video`,
`expo-secure-store` were already installed. No new permission beyond the camera.

## Config values and secrets the company must supply

* **Support e-mail / phone** — `config/contact.ts` currently has placeholders
  (`support@skillbuddy.example`, `+372 0000 0000`).
* **Company name / short description** — same file, placeholder.
* **Legal texts** — Terms, Privacy & Cookie Policy, About Us: every paragraph in
  `content/legal/*` is marked "Placeholder, replace with approved text."
  Approved translations for et/lv/lt/de are also missing (those files reuse the
  English structure with a marked placeholder note).
* **Consent wording** for the ID/face capture (biometric explicit consent) and
  the DPIA/retention policy.
* **Emergency number confirmation** — `EMERGENCY_NUMBER = "112"` in
  `lib/sos.ts`; confirm it is correct for all markets.
* **Captcha / Google / Apple credentials** — see `docs/part2-readiness.md`.

## Backend

* Branch: **not created** (repo absent). Patch:
  **`docs/backend-patches/part1.md`** — proposed branch
  `feature/missing-components-part1`, with models, migrations, endpoints,
  permissions and pytest cases.
* App features only **fully active after that branch is deployed**:
  1. verification status + re-upload list (chip/sheet currently "Pending"),
  2. `POST /users/documents` capture metadata (falls back to the old endpoint),
  3. consent records (signup + KYC) — app sends them, nothing stores them yet,
  4. support tickets (screen reports "not available yet" on 404),
  5. payout account (screen says unavailable),
  6. public client profile (not built),
  7. primary/secondary skill (not built).
* Endpoints the app calls optimistically, all 404-tolerant:
  `GET /users/verification-status`, `POST /users/documents`,
  `POST /users/consent`, `POST /users/kyc-consent`,
  `GET|PUT|DELETE /providers/payout-account`, `POST /support/tickets`,
  `POST /support/attachments`, `GET /jobs/{id}/client-profile`,
  `GET /clients/{id}/reviews`, `GET /me/reminders`.

## Remaining backend gaps (endpoint · current vs required · example)

| Endpoint | Current | Required | Example |
|---|---|---|---|
| `GET /users/verification-status` | absent | per-role status/reason/reupload | `{"status":"reupload","reupload":["residence_permit_back"]}` |
| `POST /users/documents` | absent (only `/residence-permits`) | one side + `document_type` + `captured_via`, private storage | `{"status":"pending"}` |
| `POST /users/consent`, `/users/kyc-consent` | absent | store versions + timestamp | `{"accepted_at":"2026-11-27T10:00:00Z"}` |
| `GET/PUT/DELETE /providers/payout-account` | absent | encrypted IBAN, masked output | `{"iban_masked":"EE38 •••• •••• •••• 5685"}` |
| `POST /support/tickets` | absent | store ticket, return id | `{"ticket_id":"SB-7F3K2A"}` |
| `GET /jobs/{id}/client-profile` | absent | public-safe client fields for eligible providers | `{"first_name":"Mari","rating":4.8}` |
| `GET /me/reminders` | absent | optional aggregated reminders | `{"items":[{"type":"appointment","due_at":"…"}]}` |

## What was verified

* `tsc --noEmit` — result recorded in the final report.
* Pure-logic tests: see `lib/__tests__/round3*.test.ts` (IBAN, card masking,
  verification mapping, permit rules + no-gallery source assertion, 3-second
  auto-stop, banner priority, welcome-once, SOS confirm, required-docs gate,
  support validation, metrics, join-pilot).
* Not verified: no device/emulator, so the camera screens, sheet animations and
  keyboard behaviour were not visually tested. Camera capture needs the APK.

## Files added/changed (main ones)

```
config/contact.ts, config/legal.ts
content/legal/{index,types,en,et,lv,lt,de,placeholder}.ts
lib/{verification,iban,cardDisplay,reminderBanners,welcomeBanner,sos,faceCapture,
     requiredDocuments,supportTicket,performanceMetrics,joinPilot,permitCapture}.ts
lib/__tests__/round3{Identity,Safety}.test.ts
components/{VerificationStatusChip,MaskedCard,SosButton,HomeWelcomeBanner,
            JoinPilotCard,DocumentsGateBanner}.tsx
hooks/{useKycStatus,useWelcomeSeen}.ts
app/kyc/{capture-permit,capture-face}.tsx
app/profile/{legal,about,contact-support,payout,performance,safety,documents,settings}.tsx
app/(tabs)/{index,profile}.tsx, app/(auth)/signup.tsx
services/api.ts (Part 1 methods), app.json (expo-camera plugin), package.json
docs/{part1-audit,part1-handover,part2-readiness}.md, docs/backend-patches/part1.md
```
