# Part 3+4 — final status (2026-11-29)

- Branch `feature/part4-20261128`, HEAD `b5e2253` (after `a23a97b`), pushed. Clean tree; nothing half-edited.
- `tsc -p tsconfig.json --noEmit` clean and `scripts/run-lib-tests.cjs` 92/92 files pass, both re-run after the last edit.
- Dead code: `components/BidCard.tsx` had no importer and was deleted; the live offer card is `BidOfferCard`.
- Chat entry points now respect the flag: the three "Start live support chat" buttons (services empty states, search empty state) are hidden while `isCapabilityEnabled('chat')` is false.
- Live GET audit of the OFF capabilities returned 404 for chat threads/conversations, calls, job change-requests, job versions, job recommendations, payment-methods (both paths) and notifications; `/jobs/1` answers 401, so the job route exists but needs auth and the no-providers field is unverifiable.
- All eight capabilities therefore stay OFF — no endpoint, no wiring, nothing faked. Support chat and the inbox show honest unavailable/empty states.
- Bids screen: Recommended = backend `total_score` top 3, "See all offers (N)", five-group filter, "N new bids — tap to update" pill, Reopen timer with a limit explanation; every price via `components/Price`.
- OTA: branch `preview`, runtime 1.0.5, commit `b5e2253` (previous good group `45197934-02cb-4c7d-998b-1c44654ea154`, fallback `6574425f-fea8-4da1-8ff9-b7d956e734e6`).
- No device/emulator here: nothing was visually verified.
