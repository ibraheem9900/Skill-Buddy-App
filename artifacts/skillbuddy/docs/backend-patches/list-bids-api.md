# Backend patch — List Job Bids: the bidding block + units + price ceiling

The FastAPI repo is **not** in this workspace, so this is a specification with copy-paste
code, not an applied change. Nothing was branched, migrated or deployed.

The full pack (`01_models_and_migration.py` … `05_tests.py`) already covers day notes,
`days` aliases and slot rules. This file is only what the **Bids screen** still needs.

## What already exists (do not rebuild)

* `GET /api/v1/jobs/{job_id}/bids` → `JobBidsResponse{job_id, recommended, other_offers, favourites, total_bids}`
* `POST …/accept`, `POST …/reject`, `POST`/`DELETE …/favourite`, `POST /jobs/{id}/restart-timer`
* `JobResponse.bidding_started_at`, `bidding_ends_at`, `remaining_bidding_seconds`, `timer_restart_count`, `can_restart_timer`
* `BidMilestoneResponse.arrival_at` (tz-aware date-time) + `scheduled_date` + `sequence`

## Gap 1 — no `server_time`, no bidding block on the bids response

The screen can read `bidding_ends_at` from a second request, but it cannot know how far the
phone's clock is from the server's, and `restarts_max` does not exist anywhere.

```python
# app/schemas/bid.py
from datetime import datetime
from typing import Optional
from pydantic import BaseModel

MAX_BID_RESTARTS = 3

class BiddingInfo(BaseModel):
    closes_at: Optional[datetime]      # ISO 8601 WITH offset, or null
    server_time: datetime              # the server's clock at response time
    restarts_used: int                 # == job.timer_restart_count
    restarts_max: int = MAX_BID_RESTARTS

class JobBidsResponse(BaseModel):
    # … existing fields unchanged …
    bidding: BiddingInfo
    server_time: datetime
```

```python
# app/routers/bids.py  (inside the existing "List Job Bids" handler)
from app.core.time import now_local   # TODO(verify) existing helper; must be tz-aware

def build_bidding(job) -> BiddingInfo:
    return BiddingInfo(
        closes_at=job.bidding_ends_at,          # already stored
        server_time=now_local(),                # Europe/Tallinn, tz-aware
        restarts_used=job.timer_restart_count or 0,
        restarts_max=MAX_BID_RESTARTS,
    )
```

Needed in the app: the countdown anchors on `server_time` instead of `Date.now()`, and
"Restarts used: N of 3" reads `restarts_used`/`restarts_max`.
Once this ships, `hooks/useJobBids` can drop the second job request **only** if `title` and
`request_type` are also added (gap 4) — do not remove anything.

## Gap 2 — undocumented units

Add descriptions (no field renames):

```python
acceptance_rate: int = Field(description="Percent, 0–100")
response_time_avg: int = Field(description="Average response time in MINUTES; 0 = no history")
avg_response_time_seconds: Optional[int] = Field(
    default=None, description="Same value in seconds; null when there is no history"
)
distance_km: Optional[Decimal] = Field(
    default=None, ge=0, description="Kilometres from the provider to the job; null = unknown"
)
```

## Gap 3 — no upper bound on offered_price

```python
MAX_BID_PRICE = Decimal("100000.00")

class BidCreate(BaseModel):
    offered_price: Decimal = Field(gt=0, le=MAX_BID_PRICE, decimal_places=2)
```

The Swagger example currently prints a 600-digit number because `Decimal` has no `le`.

## Gap 4 (optional) — day-number alias

```python
class JobMilestoneResponse(BaseModel):
    # … unchanged …
    @computed_field
    @property
    def day_number(self) -> int:
        return self.sequence
```

## Tests to add (`tests/test_bid_contract.py`)

```python
def test_bids_response_has_bidding_block(client, client_user, open_job):
    body = client.get(f"/api/v1/jobs/{open_job.id}/bids", headers=client_user).json()
    assert body["bidding"]["restarts_max"] == 3
    assert body["bidding"]["restarts_used"] == open_job.timer_restart_count
    assert body["bidding"]["server_time"]

def test_price_ceiling(client, provider_user, open_job):
    res = client.post(f"/api/v1/jobs/{open_job.id}/bids",
                      json={"offered_price": "100000.01", "milestones": []},
                      headers=provider_user)
    assert res.status_code == 422

def test_price_rejects_more_than_two_decimals(client, provider_user, open_job):
    res = client.post(f"/api/v1/jobs/{open_job.id}/bids",
                      json={"offered_price": "10.123", "milestones": []},
                      headers=provider_user)
    assert res.status_code == 422
```

## Message for Zeyshan

> The mobile Bids screen and provider sheet now run on the real `GET /jobs/{id}/bids`.
> Three things are still missing, all additive:
> 1. add `bidding { closes_at, server_time, restarts_used, restarts_max: 3 }` and a top-level
>    `server_time` to `JobBidsResponse`, so the countdown uses the server's clock;
> 2. document the units of `acceptance_rate` (%), `response_time_avg` (minutes) and
>    `distance_km` (km), and add nullable `avg_response_time_seconds`;
> 3. cap `BidCreate.offered_price` at 100000 (2 decimals) — the Swagger example currently
>    shows a 600-digit price.
> Please do it on `feature/list-bids-api`, run the tests above, deploy staging first, then
> promote. Nothing is renamed or removed, so the current app keeps working throughout.
