# SkillBuddy backend — ready-to-apply patch pack (Days, slots, notes, bids, addresses)

**Status:** the FastAPI backend is **not** in this workspace (Phase 0 = NO — no `main.py`,
`app/`, `alembic/`, `requirements.txt` or `pyproject.toml` anywhere; only TypeScript/Expo
code and one-off helper scripts). Nothing here was run against the real repository, so
nothing here is claimed to be applied.

These files are the complete change set the audit says is missing, written so Zeyshan can
copy each block into the file named in its header. Every name that could not be verified
against the real repo is marked `# TODO(verify)`.

## What is already correct (do NOT rewrite it)

Read from the live `https://api.skillbuddy.zeyshan.com/openapi.json` (116 paths, 147
schemas, 2026-11-24):

| Already exists | Where |
| --- | --- |
| Slot catalogue with 30-minute arrival options | `GET /api/v1/time-slots` → `TimeSlotResponse` |
| Day (milestone) list + read | `GET /api/v1/jobs/{job_id}/milestones` |
| Edit one day (partial) | `PATCH /api/v1/jobs/{job_id}/milestones/{milestone_id}` |
| Replace one day | `PUT /api/v1/jobs/{job_id}/milestones/{milestone_id}` |
| Delete one day | `DELETE /api/v1/jobs/{job_id}/milestones/{milestone_id}` |
| Per-day note on READ | `JobMilestoneResponse.note` |
| Bidding window | `JobResponse.bidding_started_at` / `bidding_ends_at` / `remaining_bidding_seconds` |
| Restart timer | `POST /api/v1/jobs/{job_id}/restart-timer` + `timer_restart_count`, `can_restart_timer` |
| Shortlist | `POST` / `DELETE /jobs/{job_id}/bids/{bid_id}/favourite` (+ `is_favourite`) |
| Accept / decline | `POST …/bids/{bid_id}/accept`, `POST …/bids/{bid_id}/reject` |
| Withdraw | `POST …/bids/{bid_id}/withdraw` |
| Full per-day arrival instants | `BidMilestoneResponse.arrival_at` (date-time) + `scheduled_date` + `arrival_time` |
| Price sanity | `BidCreate.offered_price` `exclusiveMinimum: 0` + 2-decimal pattern |

## What these patches change

1. **`note` becomes writable** (`JobMilestoneCreate` / `JobMilestoneUpdate`), with the
   500-char / control-character / trim rules and a matching Alembic migration.
2. **`server_time`** on the bids response and a `bidding` block, so the client countdown
   never trusts the phone clock, plus the product's `restarts_max = 3`.
3. **Slot rules** enforced server-side: `anytime` alone, known unique codes, at least one,
   nothing already finished today, hours capped by the 11 PM ceiling.
4. **`days` aliases** (read + bulk replace + note endpoints) so the client's vocabulary and
   the stored `milestones` rows are the same thing without breaking existing clients.
5. **Price ceiling** so the absurd Swagger example (`1e600` style decimals) is rejected.
6. **Address validation** inside Tallinn + `is_default` unset-in-same-transaction.
7. **Documented 401/403/404/409** on the touched operations (today only 422 is documented).

## Apply order

```bash
git switch -c feature/bids-days-slots-api          # never on main

# 1. model + migration
#    → app/models/job.py          (01_models_and_migration.py, part A)
#    → alembic/versions/<rev>_job_milestone_note.py (part B)
alembic upgrade head

# 2. schemas   → app/schemas/job.py + app/schemas/bid.py (02_schemas.py)
# 3. services  → app/services/job_days.py               (03_service.py)
# 4. routers   → app/routers/jobs.py, app/routers/bids.py (04_router.py)
# 5. tests     → tests/test_job_days.py, tests/test_bid_contract.py (05_tests.py)

pytest -q
```

The migration only **adds** a nullable column and backfills `NULL`. It is reversible
(`alembic downgrade -1` drops it). No existing column, row or index is touched.

## Environment / config

| Name | Value | Notes |
| --- | --- | --- |
| `APP_TIMEZONE` | `Europe/Tallinn` | Must already exist (milestone dates are documented as local). Used by the slot rules. |
| `MAX_BID_RESTARTS` | `3` | Optional override; default 3 in code. |
| `DAY_NOTE_MAX_LENGTH` | `500` | Optional override; default 500 in code. |

No new secrets, no Vercel changes, no deploy step in this pack.
