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

## 15. Suspension screen (Part 3)
- [ ] Use a pilot account whose rating is below 4.0 with at least one review (or a test account
      the backend flags as suspended): the blocking screen appears in **Pilot** mode.
- [ ] Android hardware back and the back gesture do **not** dismiss it; there is no arrow and no
      close button; the pilot tabs, jobs, wallet and bid screens are unreachable.
- [ ] Force-quit and reopen the app while suspended: the screen shows again on launch.
- [ ] Switch the device to the background and back while the suspension is lifted server-side:
      the screen disappears on the next foreground.
- [ ] "Contact support" opens the support screen from inside the block and back returns to it.
- [ ] "Switch to Client" leaves the pilot block and the client side works normally.
- [ ] "Log out" signs out and returns to the login screen.
- [ ] Rating exactly 4.00 shows no block; 3.99 shows the block.

## 16. Pilot wallet segments (Part 3)
- [ ] Overview: balance, available and on-hold come from the server; recent rows are real
      transactions with a signed amount.
- [ ] Credits: only cancellation compensations, with date, job reference (when sent) and the
      backend amount.
- [ ] Deductions / Refunds: "Not available yet" with the short explanation (never €0.00).
- [ ] Payouts: honest "Not available yet" while the API has no payout type.
- [ ] Pull to refresh on every segment; airplane mode shows the retry state.
- [ ] Long lists: 20 rows, then the "show more" control.

## 17. Earnings cards (Part 3)
- [ ] Pending earnings equals the wallet's on-hold amount, or "Not available yet" when the
      server sends no held balance.
- [ ] Completed payouts and Weekly payout schedule read "Not available yet" (no weekday is
      invented).
- [ ] The five period figures and the VAT footnote are unchanged.
- [ ] A transaction at Sunday 23:30 Tallinn time lands in the week that started on Monday.

## 18. Client wallet segments (Part 3)
- [ ] Points history splits into Earned / Redeemed / Refunded-as-points with signed points and
      the "≈ €" caption.
- [ ] Due payments and cross-job Instalments show the honest "Not available yet" note.
- [ ] Refunds shows REFUND rows when they exist, otherwise the honest unavailable state.
- [ ] Refresh and airplane mode behave like §16.

## 19. History "Successful" filter (Part 3)
- [ ] History opens on **Successful** and lists only Approved/Closed jobs.
- [ ] Chips switch to All / Cancelled / Expired without losing the pagination.
- [ ] The count line matches the visible list; there is no invented "total spent".
- [ ] Expired shows the honest note (no such status in the API).
- [ ] Switching chips and refreshing never duplicates a row.

## 20. Role guards (Part 3)
- [ ] Client role: no pilot dashboard, wallet-as-pilot, earnings, payouts or performance entry.
- [ ] Deep link to `/profile/wallet` as a client account lands somewhere safe, never a pilot screen.
- [ ] Log out, log in as another account: no previous pilot data flashes.

## 14. Regression
- [ ] Payment flow: card list uses masked numbers only.
- [ ] Kill and reopen the app: session persists, no remount loop.
- [ ] Light/dark switch: every screen above stays readable (text contrast, borders).

## 15. Part 4 — prices, urgent slots, bidding, chat, changes, provider end

> None of this was visually tested: no device or emulator was available.

### Dual prices (EUR + points)
- [ ] Service card: `€30.00` and `300 pts` (not 30 pts); stacked/inline/compact all legible.
- [ ] German/Estonian/Latvian/Lithuanian device: `30,00 €`-style formatting, no `NaN`, no blank.
- [ ] A range (`€30.00/h – €60.00/h · 300 – 600 pts/h`) never shows an invented average.
- [ ] Zero and negative (deduction) amounts keep their sign.

### Urgent 12-hour slots
- [ ] Urgent job: only slots starting within 12 h are tappable; the boundary slot at exactly 12 h is allowed.
- [ ] A slot that already started shows "Already started".
- [ ] Before 23:00, Anytime is available; after 23:00 it is not.
- [ ] No urgent slot at all → "No urgent slots are available right now" + switch to Regular.
- [ ] "Tomorrow" disabled with a hint when nothing tomorrow starts within 12 h.

### Saved-card gate
- [ ] No card: submitting opens the "Add a payment card" popup, form state is preserved.
- [ ] After adding the card the same step submits.
- [ ] Removing the card later blocks again.

### Bidding (client)
- [ ] First three bids follow the backend order (`total_score`, ties by `created_at`), "Recommended" badge.
- [ ] "See all offers (N)" opens the ranked list; filters (price/rating/distance/badges/favourites) apply.
- [ ] Active-filter chips + "Clear all" + result count.
- [ ] Scrolled down: a new bid shows a "1 new bid, tap to update" pill, no jump.
- [ ] Opening a profile/chat and coming back keeps scroll and filters.
- [ ] Zero bids after the timer: "No bids received"; "Reopen timer" works, "Restarts used 3 of 3" disables it.

### Chat and call
- [ ] Before assignment the pilot sees the note and no chat/call button.
- [ ] Client starts a chat from a bid card; the pilot can reply; the conversation is not duplicated.
- [ ] Inbox shows job title + first name + last message + unread badge, newest first.
- [ ] Client closes: read-only, "Closed" filter, pilot sees "Chat closed".
- [ ] Kill/return to the app: polling stops when the chat is not focused.

### Change requests and edit history
- [ ] Time and price requests appear as separate cards; accepting one leaves the other pending.
- [ ] Price must be greater, max 2 decimals; hours keep the day’s work before 23:00.
- [ ] Client can cancel a pending request; history shows who/when/from → to/status.
- [ ] Compare shows original vs edited, changed values highlighted, "Changes only" toggle.

### Provider end
- [ ] Client card on job details/place-bid opens the client profile; hidden on 404/403.
- [ ] Cancel accepted job: button disabled until a valid reason; "Other" requires 3–255 chars with counter.
- [ ] Job taken by another pilot disappears from the feed and reappears after a timer restart.
- [ ] Opening a 404/409 job shows "This job is no longer available" and goes back.
