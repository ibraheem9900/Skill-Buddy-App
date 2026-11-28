# SkillBuddy — Manual device test checklist (new APK, runtime 1.0.5)

Nothing in this file has been executed on a real device by the agent: there is no
device or emulator in the build environment, so camera, keyboard, sheets, safe-area
insets and banner placement are **not** visually verified. Use this list after
installing the APK from the EAS build page.

Build to install: profile `preview` (APK, internal distribution), channel `preview`,
runtimeVersion `1.0.5`, version `1.0.5`. Do not test an OTA on runtime 1.0.4 — that
runtime predates the native camera module.

Test on one Android 12+ phone in **light** and **dark** mode, German or English UI.

## 0. Install & startup
- [ ] Install the APK on a clean device (or uninstall the old app first).
- [ ] First launch reaches onboarding/login without a red screen or crash.
- [ ] Log in with a **client** account, then with a **pilot** account.
- [ ] Rotate the device on Home and Job details: no layout break, no clipped bottom bar.

## 1. Camera — residence permit (`app/kyc/capture-permit.tsx`)
- [ ] Open the flow with camera permission **denied**: a clear explanation appears with a
      button to open system settings; no crash, no blank viewfinder.
- [ ] Grant permission, re-open: live preview appears.
- [ ] Capture **front** side → preview shown → retake works → capture **back** side.
- [ ] Complete the upload: success message, files are no longer listed as local files
      (the app deletes them after a successful upload).
- [ ] Kill the app mid-capture: no leftover half-uploaded document is shown as submitted.
- [ ] Confirm the flow never opens the gallery/document picker.

## 2. Camera — face video (`app/kyc/capture-face.tsx`)
- [ ] Record: recording stops **automatically after 3 seconds**.
- [ ] The video is muted; no microphone permission prompt is shown anywhere in the app
      (Settings → Apps → SkillBuddy → Permissions should list Camera, not Microphone).
- [ ] Discard/re-record works; after a successful upload the step shows "Submitted".
- [ ] Pressing the system back button mid-recording stops the camera and leaves no
      orphan file.

## 3. SOS
- [ ] SOS button → confirmation dialog with the number to be dialled.
- [ ] Cancel: nothing is dialled.
- [ ] Confirm: the phone dialer opens with the emergency number filled in (the app does
      not place the call itself).

## 4. Keyboard & forms
- [ ] Post a job, focus the **address** field, then the **apartment** field: the keyboard
      never covers the focused input, the Next/Done button stays reachable.
- [ ] Keyboard on the bid amount form and on the pilot stepper (personal info step).
- [ ] Long text in the description: the field scrolls, the submit button stays visible.

## 5. Job details
- [ ] Back button (header and system back) returns to the previous screen once, no
      double navigation.
- [ ] Expected-hours stepper: +/- changes the value by one, min/max limits hold.
- [ ] Regular job: single-day calendar shows a 7-day strip, one day selectable.
- [ ] Urgent job: Today / Tomorrow only.
- [ ] Bottom safe-area inset respected on a gesture-navigation device (no button under
      the home indicator).

## 6. Cancel job (`app/job/[id]/cancel.tsx`)
- [ ] With an assigned pilot, more than 24 h before start: fee notice shows "No fee".
- [ ] Under 24 h: notice shows €5; under 12 h: notice shows €10 (compare with backend
      quote when it is available; the estimate label must be visible when the quote is
      missing).
- [ ] Quote returns `NONE`: the screen shows "No cancellation fee" and still asks for a
      reason and a confirmation.
- [ ] Reason list: selecting a reason enables the confirm button; the confirmation popup
      repeats the fee before the final confirm.
- [ ] After cancelling, the success message shows the charged fee when one was charged.

## 7. Pilot stepper (`app/profile/create-provider.tsx`)
- [ ] Progress indicator advances 1→6, Back/Next work, validation blocks Next on the
      personal step until required fields are valid.
- [ ] Skills step: primary required, secondary optional, secondary cannot equal primary,
      service search finds services, selected services show in the review step.
- [ ] Certification step can be skipped; permit and face steps show the current status
      (Not submitted / Pending review / Submitted) and open the right capture flow.
- [ ] Review step: consent checkbox required; submit creates the pilot profile; if the
      skills write fails, the profile is still created and an explanatory message appears.
- [ ] The whole stepper is keyboard-safe and the last button is above the safe area.

## 8. Banners
- [ ] Home banner (welcome / join pilot) shows once and stays dismissed after restarting.
- [ ] Reminder overlay appears **below the header**, above the tab bar, fades in, never
      covers the tab bar or the primary buttons on Home.
- [ ] Only one reminder is shown at a time; "+N more" opens the list.
- [ ] Dismissing one reminder persists after an app restart; the next one appears.
- [ ] Tapping a payment reminder opens the payment screen for that job; an appointment
      reminder opens that job.
- [ ] Documents banner appears on the last post-job step and on the bid screen only when
      the server actually reported missing documents.

## 9. Profile
- [ ] Profile menus open every entry (personal info, professional info, certifications,
      wallet, saved cards, support, privacy).
- [ ] Stats show real values or an explicit "not available" — never a fake 0.
- [ ] Edit profile saves and the changed value survives an app restart.

## 10. Available jobs / skills
- [ ] As a **client**: the Available tab never loads the pilot feed; a locked state with
      an explanation is shown.
- [ ] As a pilot with **no approved skills**: "Add your skills to start seeing jobs" and
      no network request to the feed.
- [ ] As a pilot with approved skills: only matching jobs appear; changing skills later
      refreshes the feed.
- [ ] A server 403/404 on the feed shows the locked state, not a crash or an empty list
      pretending there is no work.

## 11. Client History pagination (`app/(tabs)/jobs.tsx` → History)
- [ ] Scroll to the bottom: the next page loads with a spinner; no duplicate rows and no
      reordering jump.
- [ ] End of list shows the "reached the end" footer.
- [ ] Pull to refresh resets the list, no duplicates afterwards.
- [ ] Airplane mode: an inline error with retry appears, existing rows stay visible.
- [ ] Empty account shows the honest empty state.

## 12. Client profile (pilot view)
- [ ] Job details and bid screen: "Client" card appears only when the backend returns the
      profile; on a 404/403 it is absent (no placeholder numbers).
- [ ] Card → "Client profile" screen: header data + paginated reviews; empty reviews show
      an honest empty state.

## 13. Earnings (pilot)
- [ ] Week navigator: previous/next week changes the transaction list and the figures.
- [ ] Only values the backend can prove are shown; everything else reads "Not available
      yet" (never 0).
- [ ] A week with no transactions shows the empty state, a loaded empty week shows €0.00.

## 14. Regression
- [ ] Payment flow: card list uses masked numbers only.
- [ ] Kill and reopen the app: session persists, no remount loop.
- [ ] Light/dark switch: every screen above stays readable (text contrast, borders).
