# Spec — Client Profile View (pilot looking at a client)

Status: **proposal**. Everything marked *(proposal)* is not decided by the company yet and must not be
treated as a rule by anyone else. The app implements only the parts the live API can actually answer
(`GET /clients/{client_id}/reviews`); the profile header waits for the endpoint in §6.

## 1. Purpose and users

A pilot deciding whether to bid on a job needs to see who the client is: how other pilots rated them,
how long they have been on SkillBuddy, how many jobs they have posted, and whether they behave
reliably. The view exists to build **trust before the bid**, not to expose the client.

Users: registered pilots who can already see the job — the assigned pilot, or a pilot with a bid on it /
an open bid window. Clients never see this screen; they see their own profile in the client profile menu.

## 2. Entry points

| Where | Behaviour |
|---|---|
| Pilot → Job details (`/job/{id}`) | "Client" card, tap → `/job/{id}/client` |
| Pilot → Place bid (`/job/{id}/bid`) | same card above the bid form, so the pilot can check *before* bidding |
| Pilot → Accepted job | same card; the accepted pilot keeps access |
| Direct deep link `/job/{id}/client` | allowed only for a participant of that job; everyone else sees the hidden state (no data, no retry loop) |

## 3. Fields shown (public-safe only)

| Field | Source | Notes |
|---|---|---|
| First name + last initial | `first_name`, `last_initial` | "Anna B." — never the full last name |
| Avatar, initial fallback | `avatar_url` | a letter when there is no photo |
| Member since | `member_since` | "March 2025"; omitted when missing |
| Rating average + review count | `rating`, `total_reviews` | "No reviews yet" instead of 0.0 |
| Jobs posted / completed | `total_jobs` (posted), `total_jobs_completed` | shown only when sent |
| Credibility | `credibility_score` *(proposal)* | a 0–100 score or a band; see §4 |
| Reviews written by pilots | `GET /clients/{id}/reviews` | newest first, 10 per page |

**Never shown:** e-mail, phone number, street address, exact district, documents, payment methods,
wallet or spending totals, other jobs of the client, or any client id the pilot could enumerate.

## 4. Definitions *(proposal — needs boss sign-off)*

**Client credibility (proposal).** A 0–100 score, shown as a band when the backend prefers words
(HIGH / MEDIUM / LOW / UNKNOWN). Proposed inputs, each normalised 0–1 and weighted:

| Input | Weight (proposal) | Rationale |
|---|---|---|
| Share of posted jobs that reached a successful end | 35 % | posting jobs that get finished is the strongest signal |
| Share of jobs cancelled by the client | 25 % (inverted) | late cancellations hurt pilots most |
| Average pilot rating of this client | 20 % | direct, but sparse for new clients |
| Response/approval time after a job completes | 10 % (inverted) | slow approvals delay the pilot's money |
| Account age, capped at 24 months | 10 % | a floor against brand-new accounts gaming the score |

Rules that must hold: computed server-side, recalculated at most daily, `UNKNOWN` until at least
**3 finished jobs** exist *(proposal)*, and the number is never used to *hide* jobs from pilots.

**Completed job (proposal).** A job counts as completed for the client when it reached one of the
successful end states — `APPROVED`, `AUTO_APPROVED` or `CLOSED` — and at least one payment for it
reached `PAID`. Cancelled, disputed or still-paused jobs never count. *(The project document names only
Approved and Closed for the "successful" filter; whether `AUTO_APPROVED` counts for the profile is one
of the open questions.)*

## 5. Privacy rules

1. **Data minimisation**: only the eight fields above; no free-text profile from the client.
2. **No contact data**: pilots contact clients only through in-app chat; the screen links to the job,
   never to a phone number or e-mail.
3. **Authorisation per job**: the endpoint is scoped to a job id the caller can already see. A client id
   from another job must return `404`, not `403`, to avoid enumeration.
4. **No aggregation across clients**: the response must never allow sorting/searching clients.
5. **Reviews are public-safe**: the reviewer is shown as the pilot's first name + initial; a review may
   be hidden by moderation (`ReviewStatus.HIDDEN`) and then disappears from this list.
6. **Deleted or suspended client**: the card shows the display name "SkillBuddy user" and no stats,
   rather than leaking a name that was deleted.
7. **Caching**: the response is personalised and must be `Cache-Control: private, no-store`.

## 6. API contract (proposed)

```http
GET /api/v1/jobs/{job_id}/client-profile
Authorization: Bearer <pilot token>

200 {
  "client_id": 4,
  "first_name": "Anna",
  "last_initial": "B",
  "avatar_url": "https://…/a.jpg",
  "member_since": "2025-03-01",
  "rating": 4.8,
  "total_reviews": 12,
  "total_jobs": 19,
  "total_jobs_completed": 15,
  "credibility": "HIGH",              // HIGH | MEDIUM | LOW | UNKNOWN
  "credibility_score": 88             // 0–100, optional
}
403 { "detail": "Not a participant of this job" }   // pilot never bid / not assigned
404 { "detail": "Client profile not available" }    // missing job, deleted or suspended client
```

```http
GET /api/v1/clients/{client_id}/reviews?limit=10&offset=0     (EXISTS today)
200 { "items": [ { "id": "…", "rating": 5, "comment": "…", "created_at": "…",
                   "pilot_first_name": "T.", "service_id": 3 } ],
      "total": 12, "limit": 10, "offset": 0 }
```

Access rules: the profile requires job participation; the reviews list requires the same participation
(a client id alone is not enough — this is stricter than today's endpoint and is the gap in §12 of
`docs/backend-handover-all.md`).

Error behaviour in the app: **404 or 403 → the card and the screen are hidden completely** (no
placeholder numbers, no retry loop). `429`/`5xx` → the card is hidden and the screen shows a retry.

## 7. UI states

| State | What the pilot sees |
|---|---|
| Loading | the card's skeleton (one line + a small block), never a fake number |
| Data | avatar/initial, "Anna B.", member since, rating + review count, jobs, credibility, reviews list |
| New client | card without a rating ("No reviews yet"), jobs 0 is allowed if the server sends 0, reviews empty state |
| Empty reviews | "No reviews yet — pilots haven't reviewed this client" |
| Error (5xx) | inline error with Retry |
| 404 / 403 | nothing at all: no card, no screen content, no Retry |
| Deleted/suspended client | "SkillBuddy user", no stats, reviews hidden |
| Long list | 10 per page, infinite scroll, newest first, no duplicates after refresh |

## 8. Acceptance criteria

1. The card appears on job details and the bid screen exactly when the endpoint returns 200 with a
   `client_id` and a display name; otherwise nothing renders.
2. Deep-linking the screen for a job the pilot cannot see shows the hidden state, and no request loop.
3. The reviews list pages by 10, newest first, and a refresh never duplicates or reorders rows.
4. No field outside §3 is in the payload; a test asserts the exact key set.
5. A new client renders no `0.0` rating and no `0` credibility.
6. The screen is reachable in light and dark themes, respects the safe-area inset, and all copy is
   translated in en/de/et/lv/lt.

## 9. Open questions for the boss

1. Is the credibility score a **number** or a **band**? Who can see the exact formula?
2. **Minimum finished jobs** before a score is shown (proposal: 3)?
3. Which statuses count as a **completed** job for the client's profile (Approved + Closed only, or also
   `AUTO_APPROVED` / `COMPLETED`)?
4. Should a pilot see a client's **cancellation history** at all (it can feel punitive)? If yes, as a
   count or only inside credibility?
5. May a pilot **report** a client from this screen, and where does that report go (support ticket)?
6. Should the card be visible on **open jobs without a bid** (widest reach) or only after the login-gated
   bid start (least scraping risk)?
7. Retention: how long are client reviews kept, and are they deleted with the account?
