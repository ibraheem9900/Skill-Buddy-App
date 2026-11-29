# Part 3+4 — final status (2026-11-29)

- Branch `feature/part4-20261128`, HEAD `b659c44` (on top of `27684ab`), pushed to origin.
- `tsc -p tsconfig.json --noEmit`: clean. `scripts/run-lib-tests.cjs`: all 92 files pass (en/de/et/lv/lt parity, new keys in all five).
- Bids screen now wires the tested rules: Recommended = backend `total_score` top 3, "See all offers (N)", five-group offer filter (price/rating/distance/badges/shortlist), "N new bids — tap to update" pill that freezes the list during a drag, and the closed-window Reopen timer with a restart-limit explanation.
- Every offer price goes through `components/Price` (`lib/pricePoints`, EUR in cents, whole euros kept whole); the card/sheet also show the expected duration and the provider's credibility.
- Urgent 12-hour rule stays wired in the post wizard (disabled days/slots, "no urgent slots" + switch to regular).
- OTA published: branch `preview`, runtime 1.0.5, group `45197934-02cb-4c7d-998b-1c44654ea154`, commit `b659c44`. Previous good group for rollback: `6574425f-fea8-4da1-8ff9-b7d956e734e6`.
- Still flag-OFF (no documented endpoint): chat, call, change requests, job versions, recommendation trigger, saved-card status, no-providers flag, notifications.
- No device/emulator here: nothing was visually verified.
