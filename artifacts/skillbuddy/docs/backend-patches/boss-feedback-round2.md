# Backend patch — boss feedback round 2

**Status: NOT APPLIED and NOT DEPLOYED.** The FastAPI backend repository is not
in this workspace (no `main.py`, `requirements.txt`, `pyproject.toml` or
`alembic.ini` anywhere under the project), so no branch could be created here.
This document is the complete, copy-paste-ready change set for the branch
**`feature/boss-feedback-round2`** (never `main`), plus the tests that must pass
before Zeyshan merges it.

Source of truth: `https://api.skillbuddy.zeyshan.com/openapi.json` (read
2026-11-27). Everything below is written against the schemas in that file.

---

## 1. Client profile — "Total Jobs"

`GET /api/v1/clients/profile` (`ClientProfileResponse`) today returns
`total_bookings`, `total_completed_jobs`, `total_cancelled_jobs`,
`total_active_jobs`, `total_reviews`, `star_rating`, `total_amount_spent`.
There is **no** all-jobs count and **no** credit balance.

The app shows "Total Jobs" and falls back to `total_completed_jobs` until this
field exists. Add it:

```python
# app/schemas/client.py
class ClientProfileResponse(BaseModel):
    # …existing fields unchanged…
    total_jobs: int = 0  # every job the client posted, minus drafts/deleted
```

```python
# app/services/client_profile.py (where the response is assembled)
total_jobs = (
    db.query(func.count(Job.id))
    .filter(
        Job.client_id == current_user.id,
        Job.is_deleted.is_(False),          # adapt to the real soft-delete column
        Job.is_draft.is_(False),            # adapt to the real draft flag
    )
    .scalar()
    or 0
)
```

Credit Score needs **no** backend change: the app reads the same
`GET /api/v1/wallet/credits` balance that the Credit Points row already shows.

Backward compatibility: the field is additive with a `0` default, so older app
builds ignore it.

Pytest:

```python
def test_client_profile_total_jobs_excludes_drafts_and_deleted(client, db, make_job):
    make_job(client_id=client.id, status="OPEN")
    make_job(client_id=client.id, status="COMPLETED")
    make_job(client_id=client.id, status="DRAFT", is_draft=True)
    make_job(client_id=client.id, status="OPEN", is_deleted=True)

    body = client.get("/api/v1/clients/profile").json()
    assert body["total_jobs"] == 2
```

---

## 2. Pilot reputation — badge tier

`GET /api/v1/providers/profile` (`ProviderProfileResponse`) already returns
`star_rating` (number, 0–5), `total_reviews`, `badge_count` and
`credibility_score` (integer). The card is fully functional with these.

The tier **name** does not exist. Add it (nullable, additive):

```python
class ProviderProfileResponse(BaseModel):
    # …existing fields unchanged…
    badge_tier: str | None = None  # e.g. "Bronze" / "Silver" / "Gold"
```

```python
badge_tier = tier_name_for(badge_count)  # Bronze < 3, Silver < 8, Gold otherwise
```

Documented scale (from the schema and the bids payload the app already reads):
`star_rating` is a 0–5 float (4.8 is a real value); `credibility_score` is an
integer with no upper bound in the schema and is displayed exactly as sent.

Pytest:

```python
@pytest.mark.parametrize("count,tier", [(0, None), (2, "Bronze"), (5, "Silver"), (9, "Gold")])
def test_badge_tier(provider_client, count, tier):
    provider_client.profile.badge_count = count
    assert provider_client.get("/api/v1/providers/profile").json()["badge_tier"] == tier
```

---

## 3. Expected hours must fit before 23:00 (Europe/Tallinn)

Rule: for every milestone/day,
`expected_hours ≤ (23:00 − start of the LATEST selected slot)`, in whole hours.

The app now computes this before sending, but the backend must enforce it too.
Put the numbers in one module:

```python
# app/core/day_rules.py
from datetime import time

DAY_END = time(23, 0)          # Europe/Tallinn working day
DAY_START = time(8, 0)

def max_hours_for_start(start: time) -> int:
    """Whole hours from `start` until 23:00 (0 when the start is too late)."""
    start_minutes = start.hour * 60 + start.minute
    end_minutes = DAY_END.hour * 60 + DAY_END.minute
    if start_minutes >= end_minutes:
        return 0
    return (end_minutes - start_minutes) // 60

def latest_start(slot_starts: list[time]) -> time | None:
    return max(slot_starts) if slot_starts else None
```

Validation used by both Create Job and Update Job / Update Milestone:

```python
# app/services/job_rules.py
class HoursExceedSlotCapacity(HTTPException):
    def __init__(self):
        super().__init__(
            status_code=422,
            detail={
                "code": "HOURS_EXCEED_SLOT_CAPACITY",
                "message": "Expected hours do not fit before 23:00 for the latest selected slot.",
            },
        )

def validate_expected_hours(slot_starts: list[time], expected_hours: int) -> None:
    latest = latest_start(slot_starts)
    if latest is None:
        return  # legacy milestone without slots: leave historical data alone
    cap = max_hours_for_start(latest)
    if expected_hours < 1 or expected_hours > max(cap, 1):
        raise HoursExceedSlotCapacity()
```

Call it for every `JobMilestoneCreate` / `JobMilestoneUpdate` that carries
`time_slots` (or a derivable start). **Never** run it on stored rows that are
only being read: jobs created before this rule must keep rendering.

Pytest:

```python
@pytest.mark.parametrize(
    "start,expected_cap",
    [("08:00", 15), ("11:00", 12), ("14:00", 9), ("17:00", 6), ("20:00", 3)],
)
def test_day_end_cap(start, expected_cap):
    assert max_hours_for_start(time.fromisoformat(start)) == expected_cap

def test_latest_slot_wins(client, make_job_payload):
    payload = make_job_payload(slots=["MORNING", "NIGHT"], expected_hours=4)
    response = client.post("/api/v1/jobs", json=payload)
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "HOURS_EXCEED_SLOT_CAPACITY"

def test_existing_job_still_reads(client, db, make_job):
    job = make_job(expected_hours=15, slot_start=time(20, 0))  # legacy violation
    assert client.get(f"/api/v1/jobs/{job.id}").status_code == 200
```

---

## 4. Bid arrival inside the slot and before 23:00

Rules for `POST /api/v1/jobs/{job_id}/bids` (**Create Bid**) and
`PATCH /api/v1/jobs/{job_id}/bids/{bid_id}` (**Update Bid**):

1. the arrival must lie inside onte of that day's selected client slots
   (`arrival_time` is `HH:MM`, `eta_minutes` is the duration);
2. `arrival + eta_minutes ≤ 23:00`;
3. for a day that is **today** (Europe/Tallinn), the arrival must be later than
   the current time.

```python
# app/services/bid_rules.py
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

TZ = ZoneInfo("Europe/Tallinn")

def _minutes(value: time) -> int:
    return value.hour * 60 + value.minute

def validate_bid_arrival(
    *,
    arrival: time,
    eta_minutes: int,
    slot_starts: list[time],
    slot_ends: list[time],
    day: date,
) -> None:
    arrival_m = _minutes(arrival)
    inside = any(
        _minutes(start) <= arrival_m < _minutes(end)
        for start, end in zip(slot_starts, slot_ends)
    )
    if not inside:
        raise HTTPException(
            status_code=422,
            detail={"code": "ARRIVAL_OUTSIDE_SLOT",
                    "message": "Arrival must be inside one of the client's selected slots."},
        )

    if arrival_m + max(1, eta_minutes) > _minutes(time(23, 0)):
        raise HTTPException(
            status_code=422,
            detail={"code": "JOB_EXCEEDS_DAY_END",
                    "message": "Arrival plus expected hours passes 23:00."},
        )

    # Extend the existing "not in the past" check to the arrival, not only the
    # bidding window: a pilot may not promise 08:30 for a day whose 08:30 is gone.
    now = datetime.now(TZ)
    if day == now.date() and arrival_m <= _minutes(now.time()):
        raise HTTPException(
            status_code=422,
            detail={"code": "ARRIVAL_OUTSIDE_SLOT",
                    "message": "That arrival time has already passed today."},
        )
```

Call the validator inside the existing milestone loop of create/update, using
the **milestone's own day** for `day`. Keep the messages machine-readable and do
not change any existing 422 shapes that the app already parses (field-level
`detail[]` for Pydantic errors stays as it is).

Pytest:

```python
def test_arrival_outside_slot(provider_client, job_with_morning_slot):
    r = provider_client.post(f"/api/v1/jobs/{job_with_morning_slot.id}/bids", json={
        **valid_bid_payload(), "milestones": [{"milestone_id": job_with_morning_slot.milestone_id,
                                               "arrival_time": "14:00", "eta_minutes": 60}],
    })
    assert r.status_code == 422 and r.json()["detail"]["code"] == "ARRIVAL_OUTSIDE_SLOT"

def test_arrival_plus_hours_passes_day_end(provider_client, job_with_night_slot):
    r = provider_client.post(f"/api/v1/jobs/{job_with_night_slot.id}/bids", json={
        **valid_bid_payload(), "milestones": [{"milestone_id": job_with_night_slot.milestone_id,
                                               "arrival_time": "21:00", "eta_minutes": 180}],
    })
    assert r.status_code == 422 and r.json()["detail"]["code"] == "JOB_EXCEEDS_DAY_END"

def test_arrival_inside_slot_is_accepted(provider_client, job_with_morning_slot):
    assert submit(provider_client, job_with_morning_slot, "09:00", 180).status_code == 201
```

---

## 5. Urgent vs regular single-day dates

The app sends an urgent single-day job with `request_type = "URGENT"` and a real
`YYYY-MM-DD` date (today or tomorrow), and a regular single-day job with a real
date inside the next seven days. Validate both, and stay compatible with older
clients that may still send the legacy values:

```python
# app/services/job_rules.py
def validate_single_day_date(*, request_type: str, day: date, today: date) -> None:
    if day < today:
        raise HTTPException(422, detail={"code": "DATE_IN_PAST",
                                         "message": "The date cannot be in the past."})
    if str(request_type).upper() == "URGENT":
        if (day - today).days > 1:
            raise HTTPException(422, detail={"code": "URGENT_DATE_TOO_FAR",
                                             "message": "Urgent jobs are today or tomorrow only."})
    elif (day - today).days > 6:
        raise HTTPException(422, detail={"code": "DATE_OUTSIDE_WINDOW",
                                         "message": "Regular jobs are within the next 7 days."})
```

Accept the legacy enum values unchanged when they arrive, so old app versions are
not broken.

Pytest:

```python
def test_urgent_three_days_out_is_refused(client, make_job_payload):
    r = client.post("/api/v1/jobs", json=make_job_payload(
        request_type="URGENT", scheduled_at=(date.today() + timedelta(days=3)).isoformat()))
    assert r.status_code == 422 and r.json()["detail"]["code"] == "URGENT_DATE_TOO_FAR"

def test_regular_seven_days_out_is_refused(client, make_job_payload):
    r = client.post("/api/v1/jobs", json=make_job_payload(
        request_type="REGULAR", scheduled_at=(date.today() + timedelta(days=7)).isoformat()))
    assert r.status_code == 422 and r.json()["detail"]["code"] == "DATE_OUTSIDE_WINDOW"
```

---

## 6. Cancel Job — no change required

`POST /api/v1/jobs/{job_id}/cancel` already takes `JobCancelRequest`
`{ reason: str (3–255, no enum), notes: str | null, acknowledge_fee: bool }`.
The app now sends a canonical ENGLISH label for a predefined reason and the
typed text for "Other". **No `reason_code` is sent**, because the schema has no
such field; do not add one unless you also version the request.

If a `reason_code` is wanted later, add it as an OPTIONAL field
(`reason_code: str | None = None`) so current clients keep working.

Fee preview already exists and is used by the report only:
`GET /api/v1/jobs/{job_id}/cancellation-quote` → `CancellationQuoteResponse`
(`charge_type`, `amount`, `held_amount`, `refund_amount`, `manual_refund`,
`amount_due`, `requires_acknowledgement`). The app does not call it before
confirming yet; wiring it in is a product decision, not a schema gap.

---

## Message for Zeyshan (copy-paste)

> Hi Zeyshan — round-2 feedback needs a small backend branch. I could not create
> it here because the backend repo is not in this workspace, so everything is in
> `docs/backend-patches/boss-feedback-round2.md` in the app repo.
>
> Please create `feature/boss-feedback-round2` (not `main`), apply the patches in
> the document and run the pytest suites it lists. Nothing is deployed: the app
> update published today works against the current live API and degrades
> gracefully for the fields that are not there yet.
>
> What the app needs:
> 1. `ClientProfileResponse.total_jobs` (all posted jobs, no drafts/deleted) —
>    until then the app shows completed jobs in that tile.
> 2. `ProviderProfileResponse.badge_tier` (nullable) — the card works without it,
>    it just cannot print a tier name.
> 3. The 23:00 rules for expected hours and bid arrivals, with the 422 codes
>    `HOURS_EXCEED_SLOT_CAPACITY`, `ARRIVAL_OUTSIDE_SLOT`, `JOB_EXCEEDS_DAY_END`.
> 4. Urgent = today/tomorrow, regular single-day = within 7 days
>    (`URGENT_DATE_TOO_FAR`, `DATE_OUTSIDE_WINDOW`, `DATE_IN_PAST`).
>
> After it is deployed, tell me and I will verify each feature against the live
> API (GET only until you confirm writes are safe to test).
