# Part 1 — Phase 0 audit ("Missing Components Part 1")

Date: 2026-11-27. App: `artifacts/skillbuddy` (Expo SDK 57 / RN 0.86,
runtimeVersion 1.0.4, channel `preview`). Backend repository is **not** in this
workspace; all backend work is in `docs/backend-patches/part1.md`.

Legend: **COMPLETE** = exists and meets this spec, left untouched ·
**PARTIAL** = exists but misses spec parts, only the gaps were built ·
**MISSING** = built from scratch.

## Building blocks that already exist

| Block | Where | State |
|---|---|---|
| Auth / signup | `app/(auth)/signup.tsx`, `context/AuthContext`, `services/api` | email+password (+ OTP verify screen), token storage; **no T&C checkbox**, no social login, no captcha |
| Pilot "requirement form" | `app/profile/create-provider.tsx` + `edit-provider.tsx` | a form that creates/edits the provider profile (skills, bio, services, location); **not** a stepper, no documents/face step |
| Documents screen | `app/profile/documents.tsx` (`DocumentsSection`) | residence-permit + face-video rows; permit upload uses **gallery** (`launchImageLibraryAsync`), face uses the system camera via `expo-image-picker`; no status/consent/re-upload list |
| Certifications | `app/profile/certifications.tsx`, `hooks/useCertifications.ts`, `useCertificationUpload.ts` | complete (list + upload + delete) |
| Provider status field | `types/ProviderProfile.current_status`, `hooks/useProviderStatusHistory.ts`, `/providers/status-current` | provider approval status (pending/approved/…) exists for the PILOT; **no client verification status**, no reason/re-upload list, no per-role chip |
| Notifications / reminders | `hooks/useJobList`, `hooks/useClientBookings`, `hooks/useWallet`, `lib/countdown`, `app/notifications.tsx` | job/payment data exists; **no cross-tab reminder banner**, no `/me/reminders` |
| Settings screen | `app/profile/settings.tsx` | theme, notifications, language, payment, account, danger zone; **no About Us, no Privacy at the bottom** |
| "Main Menu" | Profile tab `SECTIONS` in `app/(tabs)/profile.tsx` (GENERAL section, both roles) | confirmed: there is no drawer; the profile menu list IS the main menu. It already has a Safety row and FAQs |
| Support / tickets | `app/chat/support` (chat), `app/profile/tickets.tsx`, `app/profile/raise-ticket.tsx` | **no ticket API**: `raise-ticket` is an honest "unavailable" screen; `/chat/support` is the existing chat |
| Admin review | none in this app | no admin UI/API client; provider status can only be changed by the backend |
| Camera / media libs | `package.json` | `expo-image-picker`, `expo-image-manipulator`, `expo-video`, `expo-crypto`, `expo-secure-store`; **no `expo-camera`** (added in this task), no document-picker, no webview, no `expo-av` |
| Card handling | `features/payments/utils/cardValidation.ts` | Luhn/brand/expiry + `maskLast4`; only brand/last4/expiry persisted; **no shared `MaskedCard` component**, masking not applied everywhere |
| Client public profile | `app/client/[id].tsx`, `lib/publicProfiles.ts` | provider public profile from a **bid snapshot cache**; **no client public profile for pilots**, no client reviews-for-client endpoint |
| Provider performance fields | `types` (`star_rating`, `badge_count`, `badge_tier`, `credibility_score`, `acceptance_rate`, `response_time_avg`, `total_jobs_completed`) | fields exist; **no Performance screen**; on-time/cancellation rates not in the API |
| Pilot earnings | `app/profile/wallet.tsx`, `/providers/dashboard` | wallet + monthly income; **no payout IBAN** |

## The 19 items

| # | Item | Status before this task | Evidence / gap |
|---|---|---|---|
| 3 | Live camera residence permit (front+back), no gallery | **MISSING** | `hooks/useResidencePermitUpload.ts` uses `launchImageLibraryAsync` (gallery), no camera guide, no per-side documents, no `captured_via` |
| 4 | Face video: consent, oval, countdown, auto-stop 3 s | **MISSING** | `hooks/useFaceVideoUpload.ts` uses the system camera, 15 s cap, no consent, no oval/countdown; recording phase only |
| 6 | Primary/secondary skill + optional certification (pilot) | **PARTIAL** | `app/profile/skills.tsx` + `useProviderSkills` manage a skill list (no primary/secondary distinction); certifications exist |
| 7 | "Join as SkillBuddy Pilot" on client Home | **MISSING** | client Home has no such card; `create-provider` exists but is not linked from Home and is not a stepper |
| 9 | Profile status chip + sheet, per role | **MISSING** | provider status exists as text/status history; no chip, no client status, no re-upload list |
| 8 | Missing-documents banner before posting/bidding | **MISSING** | no banner, no required-docs config |
| 18 | Legal pages with placeholder content | **PARTIAL** | `app/profile/legal.tsx` renders 3 short paragraphs of *invented* text; no per-language content source, no section structure, no "placeholder" marking |
| 17 | T&C checkbox at signup + consent record | **MISSING** | `app/(auth)/signup.tsx` has no checkbox; no consent API |
| 15/16 | Settings: About Us + Privacy at the bottom | **PARTIAL** | settings exists; missing both entries |
| 19 | Contact Us / Support ticket screen | **MISSING** | `raise-ticket.tsx` is an "unavailable" empty state; no ticket API in openapi |
| 13/14 | Safety & Help + SOS (112 confirm) on the menu | **PARTIAL** | `app/profile/safety.tsx` exists with a red SOS button, but SOS only shows an OK alert (never dials); no tips, no FAQ links, no contact; no SOS on the menu itself |
| 12 | Client public profile for pilots before bidding | **MISSING** | no client card on job details/bid, no client public endpoint |
| 10 | Pilot payout IBAN (encrypted, masked) | **MISSING** | no bank details anywhere |
| 11 | Shared masked card display everywhere | **PARTIAL** | `maskLast4` exists; no shared component; needs an audit of displays |
| 14b | Performance metrics screen (pilot) | **MISSING** | no screen |
| 1 | First-time Welcome banner | **MISSING** | none |
| 2 | Floating reminders banner (appointments + payments) | **MISSING** | none |
| 5 | Captcha on signup | **MISSING** | deferred by spec (Phase 5 doc only) |
| 6b | Google sign-up | **MISSING** | deferred (readiness doc) |
| 6c | Apple sign-up | **MISSING** | deferred (readiness doc) |
| 4b | Automatic liveness | **MISSING** | deferred (readiness doc) |

## Native impact (decides OTA vs APK in Part 2)

* **`expo-camera` is a new native module.** It is required for the custom
  full-screen ID camera (item 3) and for a 3-second self-stopping front-camera
  video (item 4). It is not in the installed APK, so **Part 2 needs a new
  EAS Android build**, not an OTA. No other native dependency or permission
  change is introduced by this task.
* `expo-image-picker` (already installed) keeps handling the avatar,
  certifications and the support-ticket screenshot (gallery allowed there).

## Notes on what "Main Menu" and "requirement form" mean here

* **Main Menu** = the Profile tab's GENERAL section (per role). There is no
  drawer or side menu in this app.
* **Pilot requirement form** = `app/profile/create-provider.tsx` (the existing
  provider-profile creation/edit form). Item 7 links the client Home card to it
  rather than inventing a second application form; the document/face steps are
  the same Documents section used elsewhere.
