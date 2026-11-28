# Message for Zeyshan — SkillBuddy API: days, slots, notes, bids, addresses

Hi Zeyshan,

I audited the live API against what the mobile app needs (read-only: `GET /openapi.json`,
`GET /docs`, unauthenticated GETs only — no writes were made to the server). Short version:
**the API is in much better shape than I expected.** Slot catalogue, day CRUD with PATCH,
withdraw, accept, reject, favourite/unfavourite and restart-timer all exist already. There
are six real gaps. Nothing was deployed and the backend repo is not in my workspace, so the
attached `docs/backend-patches/` pack contains copy-paste code that you need to apply.

## 1. Per-day note is readable but not writable  ← the blocker

`JobMilestoneResponse.note` exists and is returned, but `JobMilestoneCreate` and
`JobMilestoneUpdate` have no `note`, so the app can never SET it (the "Note for the Pilot"
field is blocked on this).

*Required:* add `note: Optional[str]` (max 500, trimmed, newlines kept, control chars
stripped) to both schemas, and store it in a new nullable `job_milestones.note` column.

```json
PATCH /api/v1/jobs/42/milestones/7
{ "note": "Gate code 1234. Dog in the yard, please call." }

200 { "id": 7, "sequence": 1, "note": "Gate code 1234. Dog in the yard, please call.", ... }
```

Rules: `note: null` clears it; omitting `note` leaves it unchanged; over 500 → 422
`DAY_NOTE_TOO_LONG`. Migration is one nullable `ADD COLUMN` (reversible).

## 2. No `server_time` anywhere → the bidding countdown uses the phone clock

`JobResponse` has `bidding_ends_at` and `remaining_bidding_seconds`, but the client cannot
know how far the server's clock is from its own, and `GET /jobs/{id}/bids` returns no
bidding block at all (it only has `job_id`, `recommended`, `other_offers`, `total_bids`).

*Required:* add to `JobBidsResponse`:

```json
{
  "job_id": 42,
  "bidding": { "closes_at": "2026-11-24T18:00:00+02:00", "server_time": "2026-11-24T16:12:03+02:00",
               "restarts_used": 1, "restarts_max": 3 },
  "server_time": "2026-11-24T16:12:03+02:00"
}
```

`restarts_max` is the product's 3 — today the app has to hardcode it. Keep
`timer_restart_count` as it is; `restarts_used` is a copy of it.

## 3. Slot rules are not enforced server-side

`time_slots` is `list[str]` with `minItems: 1` only. A client can currently send `"anytime"`
together with `"MORNING"`, an unknown code, the same code twice, or a window that already
ended today, and get a 201.

*Required 422 codes:* `SLOT_REQUIRED`, `SLOT_UNKNOWN`, `SLOT_DUPLICATE`,
`SLOT_ANYTIME_EXCLUSIVE`, `SLOT_IN_PAST` (Tallinn time). Plus
`EXPECTED_HOURS_INVALID` / `EXPECTED_HOURS_TOO_HIGH` (hours must fit between the earliest
slot's start and 23:00 — `08_11` → max 15), `MIN_DAYS_REQUIRED` (≥ 2 days for MULTI_DAY at
publish), `NOT_JOB_OWNER` (403), `JOB_NOT_EDITABLE` (409), `DAY_DATE_EXISTS` (409).

## 4. `days` vocabulary + bulk replace

The app now calls each unit a **Day**. Storing them as `milestones` is fine — please just
expose the alias and one atomic endpoint so the draft wizard can save a whole schedule:

* `GET/POST /api/v1/jobs/{job_id}/days`, `PATCH/DELETE …/days/{day_id}`
* `PUT /api/v1/jobs/{job_id}/days` — atomic bulk replace, matched by date (keep ids, delete
  missing, create new, all-or-nothing)
* `GET /api/v1/jobs/{job_id}` → add `days[]` next to `milestones[]` (same rows)
* `PUT` / `DELETE /api/v1/jobs/{job_id}/days/{day_id}/note`
* `GET /api/v1/meta/time-slots` → `{ slots, day_end_time: "23:00", timezone: "Europe/Tallinn",
  note_max_length: 500 }` (a metadata view of your existing `/time-slots`)

Please do **not** include `note` in public list/search previews — providers should see it in
job details only.

## 5. Money: no upper bound (the Swagger example is unserious)

`BidCreate.offered_price` is `exclusiveMinimum: 0` with a 2-decimal string pattern — good —
but `maximum` is missing, and the generated example shows a 600-digit number, which the
docs expose to every client. Add `le=100000` and `decimal_places=2`, and let
`BidResponse.offered_price` keep its current decimal-string format (I am NOT asking you to
switch to cents; the app already parses the string).

Also please document what the units are: `acceptance_rate` is a percentage 0–100,
`response_time_avg` is **minutes** (the app needs `avg_response_time_seconds`), `distance_km`
is kilometres, and `distance_km: null` means "unknown", not 0.

## 6. Addresses

`PUT /api/v1/addresses/{address_id}` already takes the same payload as create — thanks, that
one is done. Two things left:

* enforce Tallinn-only coordinates → 422 `ADDRESS_OUTSIDE_SERVICE_AREA`;
* `is_default` is not in `AddressCreate` / `AddressUpdate` / `AddressResponse`, so an address
  can never be marked default. Either add it (unsetting the previous default in the same
  transaction) or confirm the app should drop the client-side "default" concept.

And please add `apartment` (or confirm `landmark` is the permanent home for it) — the app
currently writes the apartment into `landmark`, which is a workaround, not a design.

## Answer format we need

Business-rule refusals are currently plain `detail` strings, so the app cannot translate
them. Either keep FastAPI's `{ "detail": [...] }` and put a stable CODE first in the message
(`"SLOT_IN_PAST: …"` — the app already parses that shape), or add
`{ "error": { "code": "...", "message": "...", "fields": [...] } }`. **Do not change the
422 shape** without telling us: the app reads `detail` today.

## How to deploy safely

1. `git switch -c feature/bids-days-slots-api` (never main).
2. Apply `docs/backend-patches/01…05`, run `alembic upgrade head` in staging first.
3. `pytest -q` — the pack includes tests for every rule above.
4. Deploy staging, run the mobile app against it, then promote.
5. Rollback: `alembic downgrade -1` drops only the new nullable column; the rest is
   additive response fields, so rolling back the code alone is also safe.

Nothing in this pack changes an existing field name, so the current app keeps working
throughout.

Thanks!
