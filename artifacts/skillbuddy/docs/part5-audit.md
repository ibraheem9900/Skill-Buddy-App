# Part 5 audit — chat & call, booking confirmation, payments

Date: 2026-12-03 · Branch `feature/part5-20261203` (local only, never pushed)
Live probes: unauthenticated GET against `https://api.skillbuddy.zeyshan.com`
(200/401/403 = route exists, 404 = missing, 405 = other method registered).
No token was read, printed or stored.

## Native capabilities already installed (package.json, unedited)

| Capability | Installed? | Evidence |
|---|---|---|
| Audio recording / playback | **NO** | no expo-av / expo-audio / expo-speech-recording module |
| Image picker | **YES** | `expo-image-picker`, `expo-image-manipulator`, `expo-camera` |
| Push notifications | **NO** | no `expo-notifications` |
| In-app payments / Stripe SDK | **NO** | no Stripe / PSP package |
| Apple Pay / Google Pay | **NO** | no wallet SDK, no native wallet config |
| WebRTC / voice calling | **NO** | no WebRTC / call module |
| WebSockets | **YES (JS runtime)** | RN global `WebSocket`; used by `lib/realtime.ts` |

Anything marked NO is "needs a new native build" and was not attempted.

## GET-only endpoint check

| Item | Endpoint | Status |
|---|---|---|
| Chat threads | `/api/v1/chat/threads` | 404 |
| Chat messages | `/api/v1/chat/threads/1/messages` | 404 |
| Conversations | `/api/v1/conversations` | 404 |
| Job chat / messages | `/api/v1/jobs/1/chat`, `/jobs/1/messages` | 404 |
| Support tickets | `/api/v1/support/tickets` | 404 |
| Support chat | `/api/v1/support/chat`, `/support/messages` | 404 |
| Calls | `/api/v1/calls`, `/calls/1`, `/jobs/1/call` | 404 |
| Notifications / push token | `/notifications`, `/notifications/device-token`, `/push-tokens` | 404 |
| Payment methods | `/api/v1/payment-methods`, `/payment-methods/cards` | 404 |
| Payment intent | `/api/v1/payments/intent` | 405 (POST registered) |
| Payment status | `/api/v1/payments/jobs/1/status` | 401 |
| Payment list | `/api/v1/jobs/1/payments` | 405 (POST registered) |
| Invoice | `/api/v1/jobs/1/invoice` | 401 |
| Payment options | `/api/v1/jobs/1/payment-options` | 401 |
| Receipt | `/api/v1/payments/1/receipt` | 404 |
| Payouts | `/providers/payouts`, `/payouts`, `/providers/payout-account` | 404 |
| Credit balance | `/api/v1/wallet/credits` | 401 |
| Provider wallet | `/api/v1/wallet/provider` | 401 |
| Job status change | `/jobs/1/start`, `/jobs/1/complete` | 405 (POST) |
| Assignment / cancel | `/jobs/1/assign-provider`, `/jobs/1/cancel`, `/jobs/1/provider-cancel` | 405 (POST) |
| "I have arrived" | `/jobs/1/arrived`, `/jobs/1/provider-arrived` | 404 |
| Job status / history | `/jobs/1/status`, `/jobs/1/status-history` | 404 |

## Decisions doc

There is **no Decisions doc in the repo**. Rules the tasks rely on but nothing
written down: chat retention period (13), VAT rate/inclusiveness (27 — the invoice
now supplies it per job, so nothing is invented), the cancellation free window
(32 — `lib/cancellationFee` uses 24 h/12 h, the gated demo constants use 1 h),
Pay Later / Instalments thresholds (26 — the backend supplies eligibility; the
local 20-task / €100 constants are demo-only), escrow release timing (23),
payment-window ownership (24), and whether the provider or the client bears the
platform fee (28). Listed as decision needed, not implemented.

## Item audit

| # | Item | Status |
|---|---|---|
| 1 | Support chat from predefined topics | PARTIAL — 5-topic form + validation (`lib/supportTicket`, `/profile/contact-support`); submit hits a 404 and falls back to email |
| 2 | Support chats kept permanently by category | NEEDS-BACKEND |
| 3 | Real-time client–provider chat | NEEDS-BACKEND |
| 4 | Voice messages ≤ 1 min | NEEDS-NATIVE-BUILD (+ no chat endpoint) |
| 5 | Images ≤ 2 MB, ≤ 5 per send | NEEDS-BACKEND (picker installed, no chat upload route) |
| 6 | Multiple threads | NEEDS-BACKEND |
| 7 | Delivery/read receipts + timestamps | FRONTEND-BUILDABLE → **built** (`lib/chatUi`) |
| 8 | Sent right/blue, received left/gray | DONE (`lib/chatUi` + thread screen) |
| 9 | Unread badge on the chat icon | PARTIAL — inbox row badge exists; badge text/total helpers built, tab badge needs real data |
| 10 | Audio calls ≤ 5 min | NEEDS-NATIVE-BUILD |
| 11 | Call screen mute / speaker / end | NEEDS-NATIVE-BUILD (honest empty screen) |
| 12 | Chat list sorted by most recent | DONE (`lib/chatRules.sortConversations`) |
| 13 | Chat retention rule | DECISION NEEDED |
| 14 | Chat continues after assignment | DONE (logic in `lib/chatRules`), unrenderable without an endpoint |
| 15 | Booking summary (details, place, time, price, chat/call) | PARTIAL — Job Details shows the real job, place, time and price; chat/call hidden |
| 16 | Push when the job starts | NEEDS-NATIVE-BUILD |
| 17 | Push when the job is done | NEEDS-NATIVE-BUILD |
| 18 | Provider locked, other bids closed | DONE — server flags (`is_bidding_open`, `assigned_provider_id`) gate accept/assign |
| 19 | Other bidders' chats and data removed | NEEDS-BACKEND (no chat exists; offers stay read-only by server flags) |
| 20 | Cancellation after assignment, both roles | DONE (`jobCancel`, `providerCancel`, screens) |
| 21 | Card / Apple Pay / Google Pay / bank / points | NEEDS-BACKEND + NEEDS-NATIVE-BUILD |
| 22 | Saved card required before posting | NEEDS-BACKEND (gate logic exists; mocked source now hidden) |
| 23 | Full payment in advance, escrow hold | NEEDS-BACKEND |
| 24 | 10-minute window, repost on failure/timeout | PARTIAL — constants + countdown helpers exist, gated; no server deadline field |
| 25 | Payment policy / failure notifications | NEEDS-NATIVE-BUILD + NEEDS-BACKEND |
| 26 | Pay Now / Pay Later / Instalments | PARTIAL — real `payment-options` + `lib/paymentPlans` + `PaymentPlans`; no charge route to enter |
| 27 | Client summary with VAT breakdown | **DONE** — real `GET /jobs/{id}/invoice` via `lib/invoiceSummary` + `InvoiceBreakdown` |
| 28 | Provider payout summary | PARTIAL — real wallet + `lib/payouts` on Earnings; per-job payout 404 |
| 29 | Full receipt on payment confirmation | PARTIAL — invoice card + status is real; no receipt endpoint (404) |
| 30 | Credit balance on the payment screen, points auto-earned | PARTIAL — real credits on the wallet; payment screen gated; earning is server-side |
| 31 | "I have arrived" with 5-minute timer | NEEDS-BACKEND — window helper **built and tested**, nothing rendered |
| 32 | Cancellation fee shown before client confirms | DONE (`lib/cancellationFee` + cancel dialog, backend quote wins) |
| 33 | PCI DSS-compliant live gateway | DECISION / BUSINESS (PSP account + native SDK) |
