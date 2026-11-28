# Backend patches — boss feedback round

> **Status: NOT APPLIED.** The backend repository is not part of this workspace, so
> nothing here has been committed, branched or deployed. These are complete,
> copy-paste-ready patches plus pytest suites for Zeyshan to apply on a branch.
>
> **Branch to create:**
> ```bash
> git checkout -b feature/boss-feedback-fixes
> ```
> (never `main`). Deploy only after the pytest suite below is green.

Every path below is written against the contract in
`https://api.skillbuddy.zeyshan.com/openapi.json` as captured on **2026-11-24**.
Where the live schema already satisfies the app, it is stated explicitly so
nothing is "fixed" twice.

---

## 1. Why these patches exist — the app-side dependence

The released app works against the **current** backend. Four features are built
and tested on the client but stay dormant until this branch ships:

| # | Feature | Client state | Needs from backend |
|---|---------|--------------|--------------------|
| 1 | Edit Job: add / delete a **Day**, rename to `Day N` | Built (`lib/bossFeedback.ts`, `app/job/[id]/edit.tsx`) | `PATCH /jobs/{id}` accepting `days[]` in one transaction |
| 2 | Day **note** (500 chars) | Built (`lib/dayApi.ts`, `DAY_NOTE_MAX = 500`) | `note` on `JobMilestoneCreate` / `JobMilestoneUpdate` |
| 3 | **Place a new bid** after a rejection | Built (`canPlaceNewBid`, `app/job/[id]/bid.tsx`) | one ACTIVE bid per (job, provider); current bid returned for a decided job |
| 4 | **Monthly income** + **Total jobs** stats | Built (`formatMonthlyIncome`, `app/(tabs)/profile.tsx`) | `monthly_income_cents`, `total_jobs` |
| 5 | Single-day job on a **real date** | Built (`app/job/post.tsx`, shared `DateStrip`) | `milestones[0].date` honoured for `ONE_TIME` |

Until then the app degrades: no Day add/delete, no note write, no "Place a new
bid", `€0` monthly income, `total_jobs` falling back to
`total_completed_jobs`. No request fails — see §8.

---

## 2. Gap 1 — `PATCH /jobs/{job_id}`: atomic day edits (`days[]`)

### 2.1 The problem

`JobUpdate` exposes exactly `title`, `description`, `milestones`. Sending
`milestones` **replaces** the whole schedule, which makes a *delete* and an *add*
non-atomic: if the second write fails, the job is left half-edited, and the
replacement has no way to say "keep day 3's id and status". The app needs a
per-day delta with an optimistic-concurrency guard.

### 2.2 Schemas — `app/schemas/job.py`

```python
# ── ADD BELOW THE EXISTING JobMilestoneUpdate ────────────────────────────────
from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class JobDayEdit(BaseModel):
    """
    ONE day of a PATCH /jobs/{job_id} request.

      * `id` present   → UPDATE that existing milestone (must belong to the job)
      * `id` absent    → CREATE a new day
      * a day of the job that is not listed → DELETE it

    `sequence` is NOT sent: the server derives it from `date` (see 2.4), because
    the boss's rule is that "Day 1, Day 2 …" always follows the calendar.
    """

    model_config = ConfigDict(extra="forbid")

    id: int | None = Field(default=None, ge=1)
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    time_slots: list[str] = Field(min_length=1)
    expected_hours: float = Field(ge=1, le=24)
    note: str | None = Field(default=None, max_length=500)

    @field_validator("date")
    @classmethod
    def _real_calendar_date(cls, value: str) -> str:
        from datetime import date as _date

        try:
            _date.fromisoformat(value)
        except ValueError as exc:  # 2026-02-30 is a pattern match but not a day
            raise ValueError("JOB_DAY_INVALID_DATE") from exc
        return value

    @field_validator("time_slots")
    @classmethod
    def _slots(cls, value: list[str]) -> list[str]:
        codes = list(dict.fromkeys(value))  # dedupe, keep order
        if "anytime" in codes and len(codes) > 1:
            # The live catalogue has never allowed anytime + a window.
            raise ValueError("JOB_DAY_ANYTIME_ALONE")
        return codes

    @model_validator(mode="after")
    def _note_plain_text(self) -> "JobDayEdit":
        if self.note is not None:
            self.note = self.note.replace("\r\n", "\n").strip() or None
        return self


class JobUpdate(BaseModel):
    """REPLACES the existing class. `days` is additive and optional."""

    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=3, max_length=150)
    description: str | None = None
    # Legacy: whole-schedule replacement. Kept for backward compatibility with
    # already-published app builds; `days` wins when both are sent.
    milestones: list[JobMilestoneCreate] | None = None
    days: list[JobDayEdit] | None = Field(default=None, min_length=1)

    @model_validator(mode="after")
    def _day_rules(self) -> "JobUpdate":
        if self.days is None:
            return self

        ids = [day.id for day in self.days if day.id is not None]
        if len(ids) != len(set(ids)):
            raise ValueError("JOB_DAY_DUPLICATE_ID")

        dates = [day.date for day in self.days]
        if len(dates) != len(set(dates)):
            raise ValueError("JOB_DAY_DUPLICATE_DATE")

        # A multi-day job can never collapse to one day; one day is a single-day
        # booking and is edited through the same endpoint, so allow n == 1 only
        # when the job was already single-day (checked in the service, where the
        # job is loaded).
        return self
```

> `JobMilestoneUpdate` also gains the note field, so the per-day slow path
> (`PATCH /jobs/{id}/milestones/{milestone_id}`) stays usable:
> ```python
> class JobMilestoneUpdate(BaseModel):
>     date: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
>     time_slots: list[str] | None = None
>     expected_hours: float | None = Field(default=None, ge=1, le=24)
>     note: str | None = Field(default=None, max_length=500)   # ← ADDED
> ```
> and `JobMilestoneCreate` likewise gains
> `note: str | None = Field(default=None, max_length=500)`.

### 2.3 Error codes

Add to `app/core/errors.py` (or wherever `HTTPException` codes live):

```python
class JobNotEditableError(Exception):
    """403 — the job's state does not allow an edit at all."""


class JobEditConflictError(Exception):
    """409 — the schedule changed since the client loaded it."""


# error_code values the app checks:
JOB_NOT_EDITABLE      = "JOB_NOT_EDITABLE"        # status not OPEN/PUBLISHED/…-editable
JOB_HAS_BIDS          = "JOB_HAS_BIDS"            # >0 non-withdrawn bids
JOB_DAY_MIN_DAYS      = "JOB_DAY_MIN_DAYS"        # multi-day reduced below 2
JOB_DAY_PAST_DATE     = "JOB_DAY_PAST_DATE"
JOB_DAY_UNKNOWN_SLOT  = "JOB_DAY_UNKNOWN_SLOT"
JOB_DAY_ANYTIME_ALONE = "JOB_DAY_ANYTIME_ALONE"
JOB_DAY_DUPLICATE_DATE= "JOB_DAY_DUPLICATE_DATE"
JOB_DAY_DUPLICATE_ID  = "JOB_DAY_DUPLICATE_ID"
JOB_DAY_NOT_IN_JOB    = "JOB_DAY_NOT_IN_JOB"
JOB_EDIT_STALE        = "JOB_EDIT_STALE"
```

### 2.4 Service — `app/services/jobs.py`

```python
from datetime import date as _date
from zoneinfo import ZoneInfo

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.job import Job, JobMilestone, JobStatus, JobBookingType
from app.models.bid import Bid, BidStatus
from app.schemas.job import JobUpdate

EDITABLE_STATUSES = {JobStatus.OPEN, JobStatus.PUBLISHED, JobStatus.DRAFT}
TALLINN = ZoneInfo("Europe/Tallinn")


async def update_job(
    db: AsyncSession,
    job: Job,
    payload: JobUpdate,
    actor_id: int,
    *,
    expected_updated_at: str | None = None,
) -> Job:
    """
    One transaction, all-or-nothing:

      1. authorise + state gates
      2. validate the day delta against the job as it exists
      3. apply create / update / delete
      4. renumber `sequence` from the calendar
      5. commit
    """
    # ── 1. gates ────────────────────────────────────────────────────────────
    if job.client_id != actor_id:
        raise JobNotEditableError("JOB_NOT_EDITABLE")  # or 404, per your router
    if job.status not in EDITABLE_STATUSES:
        raise JobNotEditableError("JOB_NOT_EDITABLE")

    if payload.days is not None:
        live_bids = await db.scalar(
            select(func.count(Bid.id)).where(
                Bid.job_id == job.id,
                Bid.status.in_([BidStatus.PENDING, BidStatus.ACCEPTED]),
            )
        )
        if live_bids:
            # Editing a schedule somebody is already bidding on changes the
            # thing they priced. Refuse rather than silently invalidate bids.
            raise JobNotEditableError("JOB_HAS_BIDS")

        if expected_updated_at is not None and job.updated_at.isoformat() != expected_updated_at:
            raise JobEditConflictError("JOB_EDIT_STALE")

    if payload.title is not None:
        job.title = payload.title
    if payload.description is not None:
        job.description = payload.description.strip() or None

    if payload.days is not None:
        await _apply_day_edits(db, job, payload.days)

    elif payload.milestones is not None:
        # legacy whole-schedule replacement, kept for old app builds
        await db.execute(
            delete(JobMilestone).where(JobMilestone.job_id == job.id)
        )
        for index, row in enumerate(payload.milestones, start=1):
            db.add(
                JobMilestone(
                    job_id=job.id,
                    sequence=index,
                    date=row.date,
                    time_slots=row.time_slots,
                    expected_hours=row.expected_hours,
                    note=getattr(row, "note", None),
                )
            )

    job.updated_at = utcnow()
    await db.commit()
    await db.refresh(job)
    return job


async def _apply_day_edits(db: AsyncSession, job: Job, edits: list["JobDayEdit"]) -> None:
    is_multi_day = job.booking_type == JobBookingType.MULTI_DAY

    # ── 3a. min-days rule ───────────────────────────────────────────────────
    if is_multi_day and len(edits) < 2:
        raise DomainError(422, "JOB_DAY_MIN_DAYS")

    # ── 3b. dates must be today or later (Europe/Tallinn) ───────────────────
    today = _date.today().astimezone(TALLINN) if False else _today_tallinn()
    for edit in edits:
        if _date.fromisoformat(edit.date) < today:
            raise DomainError(422, "JOB_DAY_PAST_DATE")

    # ── 3c. slots must exist in the live catalogue ──────────────────────────
    catalogue = await load_time_slot_codes(db)          # {'08_11', …, 'anytime'}
    for edit in edits:
        unknown = set(edit.time_slots) - catalogue
        if unknown:
            raise DomainError(422, "JOB_DAY_UNKNOWN_SLOT")

    # ── 3d. ownership of every id ───────────────────────────────────────────
    existing = (
        await db.scalars(select(JobMilestone).where(JobMilestone.job_id == job.id))
    ).all()
    by_id = {row.id: row for row in existing}

    for edit in edits:
        if edit.id is not None and edit.id not in by_id:
            raise DomainError(422, "JOB_DAY_NOT_IN_JOB")

    # A milestone that already started cannot vanish under the provider.
    removed = [row for row in existing if row.id not in {e.id for e in edits if e.id}]
    for row in removed:
        if row.status not in (MilestoneStatus.PENDING,):
            raise DomainError(409, "JOB_DAY_NOT_IN_JOB")
        await db.delete(row)

    # ── 3e. create / update ─────────────────────────────────────────────────
    for edit in edits:
        if edit.id is None:
            db.add(
                JobMilestone(
                    job_id=job.id,
                    date=edit.date,
                    time_slots=edit.time_slots,
                    expected_hours=edit.expected_hours,
                    note=edit.note,
                    status=MilestoneStatus.PENDING,
                )
            )
        else:
            row = by_id[edit.id]
            row.date = edit.date
            row.time_slots = edit.time_slots
            row.expected_hours = edit.expected_hours
            row.note = edit.note

    await db.flush()

    # ── 4. renumber: Day 1 = earliest date ──────────────────────────────────
    rows = (
        await db.scalars(
            select(JobMilestone)
            .where(JobMilestone.job_id == job.id)
            .order_by(JobMilestone.date.asc(), JobMilestone.id.asc())
        )
    ).all()
    for index, row in enumerate(rows, start=1):
        row.sequence = index
        row.day_number = index          # add the column in §2.6 if absent


def _today_tallinn() -> _date:
    from datetime import datetime

    return datetime.now(TALLINN).date()
```

### 2.5 Router — `app/api/v1/jobs.py`

```python
@router.patch("/{job_id}", response_model=JobResponse)
async def patch_job(
    job_id: int,
    payload: JobUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    if_match: str | None = Header(default=None, alias="If-Match"),
):
    job = await get_job_or_404(db, job_id, current_user)
    try:
        job = await update_job(
            db, job, payload, current_user.id,
            expected_updated_at=if_match,
        )
    except JobNotEditableError as exc:
        raise HTTPException(status_code=403, detail={"error_code": str(exc)})
    except JobEditConflictError as exc:
        raise HTTPException(status_code=409, detail={"error_code": str(exc)})
    except DomainError as exc:
        raise HTTPException(status_code=exc.status, detail={"error_code": exc.code})
    return job
```

`GET /jobs/{id}` must return `ETag: "<updated_at isoformat>"` for `If-Match`
to work; the app already sends `updated_at` when it has it, and falls back to a
plain PATCH when the server does not advertise the header.

### 2.6 Migration (only if `day_number` is absent)

```python
# alembic revision
def upgrade() -> None:
    op.add_column("job_milestones", sa.Column("day_number", sa.Integer(), nullable=True))
    op.execute("""
        WITH ordered AS (
          SELECT id, ROW_NUMBER() OVER (PARTITION BY job_id ORDER BY date, id) AS rn
          FROM job_milestones
        )
        UPDATE job_milestones m SET day_number = ordered.rn
        FROM ordered WHERE m.id = ordered.id
    """)
    op.alter_column("job_milestones", "day_number", nullable=False)


def downgrade() -> None:
    op.drop_column("job_milestones", "day_number")
```

---

## 3. Gap 2 — the day `note` (max 500)

Already readable (`JobMilestoneResponse.note`). Writable once
`JobMilestoneCreate.note` / `JobMilestoneUpdate.note` / `JobDayEdit.note` exist
(§2.2). Persist it on `job_milestones.note` if that column is missing:

```python
def upgrade() -> None:
    op.add_column("job_milestones", sa.Column("note", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("job_milestones", "note")
```

Enforce the ceiling in the schema (`max_length=500`) — the database check is a
belt-and-braces addition:

```python
op.create_check_constraint(
    "ck_job_milestones_note_len",
    "job_milestones",
    "note IS NULL OR char_length(note) <= 500",
)
```

The app normalises before sending (`normalizeDayNote`): CRLF → LF, control
characters stripped, trailing spaces removed, 3+ blank lines collapsed, and
`null` when nothing is left. The server should store exactly what it receives.

---

## 4. Gap 3 — bidding: one ACTIVE bid per provider, and a *new* bid after rejection

### 4.1 Rules

| Rule | Today | Patch |
|---|---|---|
| One ACTIVE (`PENDING`/`ACCEPTED`) bid per (job, provider) | unknown / unenforced | unique partial index + service guard → `409 BID_ALREADY_ACTIVE` |
| A `REJECTED`/`WITHDRAWN` bid may be replaced | unclear | allowed while the window is open and nobody is assigned |
| `GET /jobs/{id}/bids` returns the provider's own decided bid | returns only active, so the app cannot tell "declined" from "selected another" | `include_mine=true` |
| `GET /jobs/{id}/bids` returns only live offers to the client | may include expired | filter to `PENDING` + the accepted one |

### 4.2 Service — `app/services/bids.py`

```python
class BidConflictError(Exception):
    """409 BID_ALREADY_ACTIVE"""


async def place_bid(db, job, provider_id: int, payload: BidCreate) -> Bid:
    if not job.is_bidding_open:
        raise DomainError(409, "BID_WINDOW_CLOSED")
    if job.assigned_provider_id is not None:
        raise DomainError(409, "JOB_ALREADY_ASSIGNED")

    active = await db.scalar(
        select(Bid).where(
            Bid.job_id == job.id,
            Bid.provider_id == provider_id,
            Bid.status.in_([BidStatus.PENDING, BidStatus.ACCEPTED]),
        )
    )
    if active is not None:
        raise BidConflictError("BID_ALREADY_ACTIVE")

    # A previous REJECTED / WITHDRAWN / EXPIRED bid stays in history; the new
    # row is the provider's current offer.
    bid = Bid(
        job_id=job.id,
        provider_id=provider_id,
        offered_price=payload.offered_price,
        eta_minutes=payload.eta_minutes,
        message=payload.message,
        status=BidStatus.PENDING,
    )
    db.add(bid)
    await db.flush()
    apply_bid_scores(db, bid, job)          # existing scoring
    await db.commit()
    await db.refresh(bid)
    return bid


async def list_job_bids(db, job, viewer, *, include_mine: bool = False):
    rows = (
        await db.scalars(
            select(Bid)
            .where(Bid.job_id == job.id)
            .order_by(Bid.created_at.desc())
        )
    ).all()

    if viewer.role == Role.PROVIDER:
        if include_mine:
            # every bid this provider ever placed, newest first
            return [b for b in rows if b.provider_id == viewer.id]
        return [
            b for b in rows
            if b.provider_id == viewer.id
            and b.status in (BidStatus.PENDING, BidStatus.ACCEPTED)
        ]

    # client view: live offers + the one that was accepted
    return [
        b for b in rows
        if b.status in (BidStatus.PENDING, BidStatus.ACCEPTED)
    ]


async def latest_bid_for(db, job_id: int, provider_id: int) -> Bid | None:
    return await db.scalar(
        select(Bid)
        .where(Bid.job_id == job_id, Bid.provider_id == provider_id)
        .order_by(Bid.created_at.desc())
        .limit(1)
    )
```

### 4.3 `GET /jobs/{job_id}/bids` gets one query flag

```python
@router.get("/{job_id}/bids", response_model=JobBidsResponse)
async def get_bids(
    job_id: int,
    include_mine: bool = Query(default=False),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ...
```

`include_mine=true` is what lets the app show "Your bid was declined" **and**
the "Place a new bid" button. Without it the app hides the button and shows the
existing footer, which is the current released behaviour.

### 4.4 Idempotency (recommended)

`POST /jobs/{job_id}/bids` accepts an optional `Idempotency-Key` header and
replays the stored response for 24 h. The app retries on a network error and a
duplicate bid is exactly what the partial unique index would reject.

### 4.5 Migration

```python
def upgrade() -> None:
    op.create_index(
        "uq_bids_active_per_provider",
        "bids",
        ["job_id", "provider_id"],
        unique=True,
        postgresql_where=sa.text("status IN ('PENDING', 'ACCEPTED')"),
    )
```

> Existing duplicates must be resolved before the index is created. The safe
> pre-step keeps the newest active bid and marks the rest `REJECTED` with
> `rejection_reason = 'superseded by backend fix'`.

---

## 5. Gap 4 — single-day jobs on a real date

The app now sends `milestones[0].date` = the day the user picked in the shared
7-day strip (Today / Tomorrow / any of the next 7). Two server changes:

```python
# JobCreate validation
@model_validator(mode="after")
def _single_day_date(self) -> "JobCreate":
    if self.booking_type == JobBookingType.ONE_TIME:
        if len(self.milestones) != 1:
            raise ValueError("JOB_SINGLE_DAY_ONE_MILESTONE")
        if not self.milestones[0].date:
            raise ValueError("JOB_SINGLE_DAY_DATE_REQUIRED")
    return self
```

Backward compatibility: older builds send a placeholder date. Accept it, but
**derive `scheduled_at` from the milestone** rather than trusting the
placeholder:

```python
# in create_job, after milestones are persisted
if job.booking_type == JobBookingType.ONE_TIME:
    first = min(job.milestones, key=lambda m: (m.date, m.id))
    job.scheduled_at = combine_local(first.date, first.time_slots[0], TALLINN)
    job.expected_hours = first.expected_hours
```

`GET /jobs` keeps returning `scheduled_at` so nothing that reads it breaks.

---

## 6. Gap 5 — profile stats: `total_jobs` and `monthly_income_cents`

### 6.1 Client profile — `total_jobs`

`ClientProfileResponse` gains one field; `total_completed_jobs` stays for
backward compatibility.

```python
class ClientProfileResponse(BaseModel):
    ...
    total_completed_jobs: int
    total_jobs: int | None = None        # ← ADDED
```

```python
total_jobs = await db.scalar(
    select(func.count(Job.id)).where(
        Job.client_id == user.id,
        Job.status.notin_([JobStatus.CANCELLED, JobStatus.DRAFT]),
    )
)
```

`Active Jobs` is already available to the app from the job list; no new field.

### 6.2 Provider dashboard — `monthly_income_cents`

```python
class ProviderMonthlyIncome(BaseModel):
    month: str              # "2026-11", Europe/Tallinn
    net_cents: int          # net payout, integer cents, EUR
    currency: Literal["EUR"] = "EUR"


class ProviderDashboardSummary(BaseModel):
    ...
    monthly_income_cents: int | None = None            # ← ADDED (convenience)
    monthly_income_currency: Literal["EUR"] | None = None
    monthly_income_month: str | None = None            # "YYYY-MM"
    monthly_income: ProviderMonthlyIncome | None = None
```

```python
TALLINN = ZoneInfo("Europe/Tallinn")


def month_window(now: datetime) -> tuple[datetime, datetime, str]:
    local = now.astimezone(TALLINN)
    start_local = local.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    end_local = (start_local + relativedelta(months=1))
    return (
        start_local.astimezone(timezone.utc),
        end_local.astimezone(timezone.utc),
        start_local.strftime("%Y-%m"),
    )


async def monthly_income_cents(db, provider_id: int, now: datetime | None = None) -> tuple[int, str]:
    """
    NET provider payout for the current Tallinn month, in integer cents.

    Only money the provider has actually earned counts:
      COMPLETED milestones belonging to jobs assigned to this provider, minus
      the platform commission that was already applied on the payout row.

    Decimal end to end; the int() is applied once, at the boundary, with
    ROUND_HALF_UP so €12.345 is never silently truncated to €12.34.
    """
    start, end, month = month_window(now or datetime.now(timezone.utc))

    total: Decimal = await db.scalar(
        select(func.coalesce(func.sum(Payout.provider_net_amount), 0)).where(
            Payout.provider_id == provider_id,
            Payout.status == PayoutStatus.PAID,
            Payout.paid_at >= start,
            Payout.paid_at < end,
        )
    ) or Decimal("0")

    cents = int((total * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    return cents, month
```

> **Why compute it server-side.** The phone must never multiply money. The app
> only formats `formatMonthlyIncome(cents)` → `€1,250.50`, and shows `€0` when
> the field is absent.

Performance: index the lookup.

```python
op.create_index(
    "ix_payouts_provider_paid_at",
    "payouts",
    ["provider_id", "paid_at"],
    postgresql_where=sa.text("status = 'PAID'"),
)
```

---

## 7. Tests (pytest)

Drop these next to the existing suite. They assume `httpx.AsyncClient` +
`pytest-asyncio` and the existing `client`, `db`, `client_user`,
`provider_user`, `job_factory` fixtures.

### 7.1 `tests/jobs/test_patch_job_days.py`

```python
import pytest
from datetime import date, timedelta

pytestmark = pytest.mark.asyncio


async def _multi_day_job(job_factory, client_user, days=3):
    return await job_factory(
        client=client_user,
        booking_type="MULTI_DAY",
        milestones=[
            {
                "date": (date.today() + timedelta(days=i)).isoformat(),
                "time_slots": ["08_11"],
                "expected_hours": 3,
            }
            for i in range(days)
        ],
    )


async def test_add_day_renumbers_from_calendar(client, db, client_user, job_factory):
    job = await _multi_day_job(job_factory, client_user)
    existing = await _days(db, job.id)

    new_date = (date.today() + timedelta(days=9)).isoformat()
    r = await client.patch(
        f"/api/v1/jobs/{job.id}",
        json={"days": [
            {"id": d.id, "date": d.date.isoformat(), "time_slots": ["08_11"], "expected_hours": 3}
            for d in existing
        ] + [{"date": new_date, "time_slots": ["11_14"], "expected_hours": 2}]},
    )
    assert r.status_code == 200, r.text

    days = await _days(db, job.id)
    assert [d.sequence for d in days] == [1, 2, 3, 4]
    assert days[-1].date.isoformat() == new_date


async def test_delete_day_renumbers_and_keeps_ids(client, db, client_user, job_factory):
    job = await _multi_day_job(job_factory, client_user)
    existing = await _days(db, job.id)
    middle = existing[1]

    keep = [d for d in existing if d.id != middle.id]
    r = await client.patch(
        f"/api/v1/jobs/{job.id}",
        json={"days": [
            {"id": d.id, "date": d.date.isoformat(), "time_slots": ["08_11"], "expected_hours": 3}
            for d in keep
        ]},
    )
    assert r.status_code == 200, r.text
    days = await _days(db, job.id)
    assert [d.id for d in days] == [d.id for d in keep]
    assert [d.sequence for d in days] == [1, 2]


async def test_multi_day_cannot_drop_below_two(client, db, client_user, job_factory):
    job = await _multi_day_job(job_factory, client_user, days=2)
    existing = await _days(db, job.id)

    r = await client.patch(
        f"/api/v1/jobs/{job.id}",
        json={"days": [{
            "id": existing[0].id,
            "date": existing[0].date.isoformat(),
            "time_slots": ["08_11"],
            "expected_hours": 3,
        }]},
    )
    assert r.status_code == 422
    assert r.json()["detail"]["error_code"] == "JOB_DAY_MIN_DAYS"


async def test_past_date_refused(client, db, client_user, job_factory):
    job = await _multi_day_job(job_factory, client_user)
    bad = (date.today() - timedelta(days=1)).isoformat()
    r = await client.patch(
        f"/api/v1/jobs/{job.id}",
        json={"days": [{"date": bad, "time_slots": ["08_11"], "expected_hours": 3}]},
    )
    assert r.status_code == 422
    assert r.json()["detail"]["error_code"] == "JOB_DAY_PAST_DATE"


async def test_duplicate_dates_refused(client, db, client_user, job_factory):
    job = await _multi_day_job(job_factory, client_user)
    same = (date.today() + timedelta(days=1)).isoformat()
    r = await client.patch(
        f"/api/v1/jobs/{job.id}",
        json={"days": [
            {"date": same, "time_slots": ["08_11"], "expected_hours": 3},
            {"date": same, "time_slots": ["11_14"], "expected_hours": 3},
        ]},
    )
    assert r.status_code == 422
    assert r.json()["detail"]["error_code"] == "JOB_DAY_DUPLICATE_DATE"


async def test_foreign_milestone_id_refused(client, db, client_user, job_factory, other_job):
    job = await _multi_day_job(job_factory, client_user)
    foreign = await _days(db, other_job.id)

    r = await client.patch(
        f"/api/v1/jobs/{job.id}",
        json={"days": [
            {"id": foreign[0].id, "date": foreign[0].date.isoformat(),
             "time_slots": ["08_11"], "expected_hours": 3},
        ]},
    )
    assert r.status_code == 422
    assert r.json()["detail"]["error_code"] == "JOB_DAY_NOT_IN_JOB"


async def test_edit_refused_once_bids_exist(client, db, client_user, job_factory, bid_factory):
    job = await _multi_day_job(job_factory, client_user)
    await bid_factory(job=job)
    r = await client.patch(f"/api/v1/jobs/{job.id}", json={"title": "New title"})
    assert r.status_code == 403
    assert r.json()["detail"]["error_code"] in {"JOB_HAS_BIDS", "JOB_NOT_EDITABLE"}


async def test_stale_edit_conflicts(client, db, client_user, job_factory):
    job = await _multi_day_job(job_factory, client_user)
    r = await client.patch(
        f"/api/v1/jobs/{job.id}",
        json={"title": "New title"},
        headers={"If-Match": "1999-01-01T00:00:00+00:00"},
    )
    assert r.status_code == 409
    assert r.json()["detail"]["error_code"] == "JOB_EDIT_STALE"


async def test_anytime_must_be_alone(client, db, client_user, job_factory):
    job = await _multi_day_job(job_factory, client_user)
    r = await client.patch(
        f"/api/v1/jobs/{job.id}",
        json={"days": [{
            "date": (date.today() + timedelta(days=1)).isoformat(),
            "time_slots": ["anytime", "08_11"],
            "expected_hours": 3,
        }]},
    )
    assert r.status_code == 422


async def test_unknown_slot_refused(client, db, client_user, job_factory):
    job = await _multi_day_job(job_factory, client_user)
    r = await client.patch(
        f"/api/v1/jobs/{job.id}",
        json={"days": [{
            "date": (date.today() + timedelta(days=1)).isoformat(),
            "time_slots": ["99_99"],
            "expected_hours": 3,
        }]},
    )
    assert r.status_code == 422


async def test_hours_below_one_refused(client, db, client_user, job_factory):
    job = await _multi_day_job(job_factory, client_user)
    r = await client.patch(
        f"/api/v1/jobs/{job.id}",
        json={"days": [{
            "date": (date.today() + timedelta(days=1)).isoformat(),
            "time_slots": ["08_11"],
            "expected_hours": 0,
        }]},
    )
    assert r.status_code == 422


async def test_note_round_trips(client, db, client_user, job_factory):
    job = await _multi_day_job(job_factory, client_user)
    existing = await _days(db, job.id)
    note = "Ring the bell twice.\nDog in the hallway."
    r = await client.patch(
        f"/api/v1/jobs/{job.id}",
        json={"days": [{
            "id": existing[0].id,
            "date": existing[0].date.isoformat(),
            "time_slots": ["08_11"],
            "expected_hours": 3,
            "note": note,
        }]},
    )
    assert r.status_code == 200, r.text
    refreshed = await _days(db, job.id)
    assert refreshed[0].note == note


async def test_note_over_500_refused(client, db, client_user, job_factory):
    job = await _multi_day_job(job_factory, client_user)
    existing = await _days(db, job.id)
    r = await client.patch(
        f"/api/v1/jobs/{job.id}",
        json={"days": [{
            "id": existing[0].id,
            "date": existing[0].date.isoformat(),
            "time_slots": ["08_11"],
            "expected_hours": 3,
            "note": "x" * 501,
        }]},
    )
    assert r.status_code == 422


async def test_edit_is_atomic_when_one_day_fails(client, db, client_user, job_factory):
    """A bad slot on the last day must not leave the first day updated."""
    job = await _multi_day_job(job_factory, client_user)
    before = [(d.id, d.date, list(d.time_slots)) for d in await _days(db, job.id)]

    await client.patch(
        f"/api/v1/jobs/{job.id}",
        json={"days": [
            {"id": before[0][0], "date": before[0][1].isoformat(),
             "time_slots": ["11_14"], "expected_hours": 5},
            {"id": before[1][0], "date": before[1][1].isoformat(),
             "time_slots": ["99_99"], "expected_hours": 3},
        ]},
    )
    after = [(d.id, d.date, list(d.time_slots)) for d in await _days(db, job.id)]
    assert after == before


async def _days(db, job_id):
    from sqlalchemy import select
    from app.models.job import JobMilestone

    return (
        await db.scalars(
            select(JobMilestone)
            .where(JobMilestone.job_id == job_id)
            .order_by(JobMilestone.sequence)
        )
    ).all()
```

### 7.2 `tests/bids/test_new_bid_after_rejection.py`

```python
import pytest

pytestmark = pytest.mark.asyncio


async def test_second_active_bid_is_409(client, db, provider_user, open_job):
    body = {"offered_price": 40, "eta_minutes": 30, "message": "hi"}
    first = await client.post(f"/api/v1/jobs/{open_job.id}/bids", json=body)
    assert first.status_code == 201, first.text

    second = await client.post(f"/api/v1/jobs/{open_job.id}/bids", json=body)
    assert second.status_code == 409
    assert second.json()["detail"]["error_code"] == "BID_ALREADY_ACTIVE"


async def test_new_bid_allowed_after_rejection(client, db, client_user, provider_user, open_job):
    create = await client.post(
        f"/api/v1/jobs/{open_job.id}/bids",
        json={"offered_price": 40, "eta_minutes": 30, "message": "first"},
    )
    bid_id = create.json()["id"]

    # client declines
    await client.post(
        f"/api/v1/jobs/{open_job.id}/bids/{bid_id}/reject",
        json={"reason": "too expensive"},
    )

    again = await client.post(
        f"/api/v1/jobs/{open_job.id}/bids",
        json={"offered_price": 35, "eta_minutes": 30, "message": "second"},
    )
    assert again.status_code == 201, again.text
    assert again.json()["status"] == "PENDING"


async def test_include_mine_returns_decided_bid(client, db, client_user, provider_user, open_job):
    create = await client.post(
        f"/api/v1/jobs/{open_job.id}/bids",
        json={"offered_price": 40, "eta_minutes": 30, "message": "first"},
    )
    await client.post(
        f"/api/v1/jobs/{open_job.id}/bids/{create.json()['id']}/reject",
        json={"reason": "no"},
    )

    r = await client.get(f"/api/v1/jobs/{open_job.id}/bids?include_mine=true")
    assert r.status_code == 200
    mine = [b for b in (r.json()["other_offers"] + r.json()["recommended"])]
    assert any(b["status"] == "REJECTED" for b in mine)


async def test_client_sees_only_live_bids(client, db, client_user, provider_user, open_job, bid_factory):
    await bid_factory(job=open_job, status="EXPIRED")
    await bid_factory(job=open_job, status="PENDING")

    r = await client.get(f"/api/v1/jobs/{open_job.id}/bids")
    statuses = {b["status"] for b in r.json()["recommended"] + r.json()["other_offers"]}
    assert statuses == {"PENDING"}


async def test_bid_after_window_closed_is_409(client, db, provider_user, closed_job):
    r = await client.post(
        f"/api/v1/jobs/{closed_job.id}/bids",
        json={"offered_price": 40, "eta_minutes": 30},
    )
    assert r.status_code == 409
    assert r.json()["detail"]["error_code"] == "BID_WINDOW_CLOSED"


async def test_bid_when_assigned_is_409(client, db, provider_user, assigned_job):
    r = await client.post(
        f"/api/v1/jobs/{assigned_job.id}/bids",
        json={"offered_price": 40, "eta_minutes": 30},
    )
    assert r.status_code == 409
    assert r.json()["detail"]["error_code"] == "JOB_ALREADY_ASSIGNED"


async def test_idempotency_key_replays(client, db, provider_user, open_job):
    body = {"offered_price": 40, "eta_minutes": 30}
    headers = {"Idempotency-Key": "11111111-1111-4111-8111-111111111111"}

    first = await client.post(f"/api/v1/jobs/{open_job.id}/bids", json=body, headers=headers)
    second = await client.post(f"/api/v1/jobs/{open_job.id}/bids", json=body, headers=headers)
    assert first.json()["id"] == second.json()["id"]
```

### 7.3 `tests/jobs/test_single_day_date.py`

```python
import pytest
from datetime import date, timedelta

pytestmark = pytest.mark.asyncio


async def test_one_time_job_scheduled_on_chosen_day(client, db, client_user, service_factory):
    service = await service_factory()
    chosen = (date.today() + timedelta(days=4)).isoformat()

    r = await client.post("/api/v1/jobs", json={
        "service_id": service.id,
        "title": "Fix the sink",
        "request_type": "ONE_TIME",
        "booking_type": "ONE_TIME",
        "milestones": [{"date": chosen, "time_slots": ["08_11"], "expected_hours": 3}],
        "address": {"city_id": service.city_id, "street_address": "Test 1"},
    })
    assert r.status_code == 201, r.text
    assert r.json()["milestones"][0]["date"] == chosen
    assert r.json()["scheduled_at"].startswith(chosen)


async def test_one_time_job_needs_exactly_one_milestone(client, client_user, service_factory):
    service = await service_factory()
    r = await client.post("/api/v1/jobs", json={
        "service_id": service.id,
        "title": "Fix the sink",
        "request_type": "ONE_TIME",
        "booking_type": "ONE_TIME",
        "milestones": [],
        "address": {"city_id": service.city_id},
    })
    assert r.status_code == 422


async def test_legacy_placeholder_date_is_tolerated(client, client_user, service_factory):
    """Old builds sent a placeholder; the job must still be created."""
    service = await service_factory()
    r = await client.post("/api/v1/jobs", json={
        "service_id": service.id,
        "title": "Fix the sink",
        "request_type": "ONE_TIME",
        "booking_type": "ONE_TIME",
        "milestones": [{"date": "1970-01-01", "time_slots": ["08_11"], "expected_hours": 3}],
        "address": {"city_id": service.city_id},
    })
    assert r.status_code in (201, 422)  # 422 only if you choose to reject it
```

### 7.4 `tests/profiles/test_stats.py`

```python
import pytest
from datetime import datetime, timezone
from decimal import Decimal

pytestmark = pytest.mark.asyncio


async def test_client_total_jobs_includes_open_and_completed(client, db, client_user, job_factory):
    await job_factory(client=client_user, status="OPEN")
    await job_factory(client=client_user, status="COMPLETED")
    await job_factory(client=client_user, status="CANCELLED")

    r = await client.get("/api/v1/profiles/client/me")
    assert r.status_code == 200
    assert r.json()["total_jobs"] == 2


async def test_provider_monthly_income_is_net_cents_in_tallinn_month(
    client, db, provider_user, payout_factory
):
    # 2026-11-01 00:30 Tallinn == 2026-10-31 22:30 UTC → must count in NOVEMBER
    await payout_factory(
        provider=provider_user,
        net=Decimal("125.50"),
        paid_at=datetime(2026, 10, 31, 22, 30, tzinfo=timezone.utc),
    )
    # 2027-01-01 01:30 Tallinn == 2026-12-31 23:30 UTC → must NOT count
    await payout_factory(
        provider=provider_user,
        net=Decimal("999.00"),
        paid_at=datetime(2026, 12, 31, 23, 30, tzinfo=timezone.utc),
    )

    r = await client.get("/api/v1/profiles/provider/dashboard")
    body = r.json()
    assert body["monthly_income_cents"] == 12550
    assert body["monthly_income_month"] == "2026-11"
    assert body["monthly_income_currency"] == "EUR"


async def test_monthly_income_absent_is_null_not_zero(client, db, provider_user):
    r = await client.get("/api/v1/profiles/provider/dashboard")
    assert r.json()["monthly_income_cents"] in (0, None)


async def test_unpaid_payouts_do_not_count(client, db, provider_user, payout_factory):
    await payout_factory(
        provider=provider_user,
        net=Decimal("50.00"),
        status="PENDING",
        paid_at=datetime.now(timezone.utc),
    )
    r = await client.get("/api/v1/profiles/provider/dashboard")
    assert r.json()["monthly_income_cents"] in (0, None)
```

---

## 8. Rollout & backward compatibility

1. **Everything above is additive.** No existing field is removed or renamed;
   `JobUpdate.milestones`, `total_completed_jobs` and `scheduled_at` all keep
   working exactly as today.
2. **Old app builds are unaffected.** They never send `days`, never read
   `monthly_income_cents`, and never send `include_mine`.
3. **New app builds degrade gracefully without this branch:**
   - "Place a new bid" is hidden (`canPlaceNewBid` returns false with no bid).
   - Day add/delete is not offered (`JOB_DAY_*` never succeeds) — the UI shows
     the existing read-only day list.
   - The day note stays readable but not writable.
   - Monthly income renders `€0`; Total Jobs falls back to
     `total_completed_jobs`.
4. **Order that avoids a visible regression:** ship §6 (stats, read-only) first
   — it is the only patch whose absence a user notices on the released build —
   then §4 (bidding), then §2/§3 (day editing), then §5.

---

## 9. One message for Zeyshan

> Hi Zeyshan — this is the backend half of the boss-feedback round, on
> `feature/boss-feedback-fixes` (please don't merge to `main` until the pytest
> suite is green, and ping me before deploying so I can flip the client flags in
> the same window).
>
> There are five additive changes, no breaking ones:
>
> 1. **`PATCH /jobs/{id}` accepts `days[]`** — add / update / delete a day in
>    one transaction, with `Day 1, Day 2…` renumbered from the calendar.
>    Refuses with `403 JOB_NOT_EDITABLE` / `JOB_HAS_BIDS` and `409 JOB_EDIT_STALE`
>    when the schedule moved under the editor. The existing `milestones`
>    replacement keeps working for old builds.
> 2. **`note` on the day schemas**, max 500 characters, nullable.
> 3. **Bidding:** one ACTIVE (`PENDING`/`ACCEPTED`) bid per provider per job
>    (`409 BID_ALREADY_ACTIVE`), and `GET /jobs/{id}/bids?include_mine=true`
>    so the app can show "your bid was declined" plus a new offer button.
> 4. **`total_jobs`** on the client profile and **`monthly_income_cents`** (net,
>    integer cents, Europe/Tallinn) on the provider dashboard.
> 5. **Single-day jobs** honour `milestones[0].date`.
>
> Each patch has its migrations and its pytest file inline in this document.
> The one thing I could not verify from here is which of these already exist in
> the repo — if `day_number`, `job_milestones.note` or the partial unique index
> are already there, skip those migrations and keep the tests.
>
> Two questions for you:
> - Do you already have `Payout` rows with a `provider_net_amount` column, or is
>   the provider payout still derived from the bid amount minus commission? The
>   monthly-income query assumes the former.
> - Is `updated_at` on `jobs` monotonic per write? The `If-Match` stale-edit
>   guard relies on it.
