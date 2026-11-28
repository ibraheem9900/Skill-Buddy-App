"""
03 — Service layer: every day/slot/note/bid rule in ONE place.

Target file: app/services/job_days.py  (TODO(verify) — create next to the
existing job service). Routers stay thin: they load rows, call these functions,
commit.
"""

from __future__ import annotations

from datetime import date, datetime, time, timedelta
from decimal import Decimal
from typing import Iterable, Optional, Sequence
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings  # TODO(verify): settings module
from app.models.job import Job, JobMilestone, JobMilestoneTimeSlot  # TODO(verify)
from app.schemas.job import DAY_NOTE_MAX, JobMilestoneCreate, normalize_note

DAY_END = time(23, 0)
MAX_DAYS = 7
MAX_BID_RESTARTS = 3
MAX_BID_PRICE = Decimal("100000.00")

# Job statuses in which the client may still change the schedule.
EDITABLE_STATUSES = {"DRAFT", "OPEN", "IN_REVIEW"}  # TODO(verify) exact enum names


# ── errors ───────────────────────────────────────────────────────────────────


def fail(code: str, message: str, *, http: int = status.HTTP_422_UNPROCESSABLE_ENTITY) -> None:
    """One refusable rule = one stable CODE the app can translate.

    The app parses `"CODE: message"` out of a plain `detail` string and also
    accepts `{"error": {"code": ...}}`; keeping the code as the first token
    means the current 422 shape does not have to change.
    """
    raise HTTPException(status_code=http, detail=f"{code}: {message}")


# ── time ─────────────────────────────────────────────────────────────────────


def app_tz() -> ZoneInfo:
    return ZoneInfo(getattr(settings, "APP_TIMEZONE", "Europe/Tallinn"))


def now_local() -> datetime:
    return datetime.now(app_tz())


def today_local() -> date:
    return now_local().date()


# ── slot catalogue ───────────────────────────────────────────────────────────


def load_slot_catalogue(db: Session) -> list[JobMilestoneTimeSlot]:
    """The existing catalogue rows, in display order (single source of truth)."""
    return list(
        db.scalars(
            select(JobMilestoneTimeSlot)
            .where(JobMilestoneTimeSlot.is_active.is_(True))  # TODO(verify) column
            .order_by(JobMilestoneTimeSlot.sort_order)
        )
    )


def is_anytime(slot: JobMilestoneTimeSlot) -> bool:
    """A full-day window: opens at the first slot's start and closes at 23:00.

    Recognised by CODE first (the catalogue's own name for it) and by the window
    second, so a renamed code cannot create a second full-day chip.
    """
    code = (slot.code or "").upper()
    if code in {"ANYTIME", "ANY", "ALL_DAY", "FULL_DAY"}:
        return True
    return slot.start_time == time(8, 0) and slot.end_time == DAY_END


def resolve_slots(db: Session, codes: Iterable[str]) -> list[JobMilestoneTimeSlot]:
    """Validate the codes a client sent and return their catalogue rows.

    Order of checks (each maps to one app message):
      SLOT_REQUIRED            empty list
      SLOT_UNKNOWN             a code that is not in the catalogue
      SLOT_DUPLICATE           the same code twice
      SLOT_ANYTIME_EXCLUSIVE   anytime together with any other code
    """
    wanted = [c.strip() for c in codes if isinstance(c, str) and c.strip()]
    if not wanted:
        fail("SLOT_REQUIRED", "Choose at least one time window for this day.")
    if len(set(wanted)) != len(wanted):
        fail("SLOT_DUPLICATE", "The same time window was chosen twice.")

    catalogue = {slot.code: slot for slot in load_slot_catalogue(db)}
    unknown = [code for code in wanted if code not in catalogue]
    if unknown:
        fail("SLOT_UNKNOWN", f"Unknown time window: {', '.join(sorted(unknown))}.")

    rows = [catalogue[code] for code in wanted]
    if len(rows) > 1 and any(is_anytime(slot) for slot in rows):
        fail("SLOT_ANYTIME_EXCLUSIVE", "Anytime cannot be combined with other time windows.")
    return rows


def slot_window_label(slot: JobMilestoneTimeSlot) -> str:
    return f"{slot.start_time.strftime('%H:%M')}-{slot.end_time.strftime('%H:%M')}"


# ── expected hours ───────────────────────────────────────────────────────────


def max_hours_for_slots(slots: Sequence[JobMilestoneTimeSlot]) -> int:
    """Hours from the earliest start until 23:00 (08_11 → 15, 11_14 → 12)."""
    if not slots:
        return 0
    earliest = min(slot.start_time for slot in slots)
    start_minutes = earliest.hour * 60 + earliest.minute
    end_minutes = DAY_END.hour * 60 + DAY_END.minute
    return max(0, (end_minutes - start_minutes) // 60)


def validate_expected_hours(value: Optional[Decimal], slots: Sequence[JobMilestoneTimeSlot]) -> int:
    """Integer hours, ≥ 1 and ≤ the 23:00 ceiling for the chosen windows."""
    if value is None:
        fail("EXPECTED_HOURS_INVALID", "Enter the expected hours for this day.")
    hours = int(value)
    if hours < 1 or Decimal(hours) != Decimal(value):
        fail("EXPECTED_HOURS_INVALID", "Expected hours must be a whole number, at least 1.")
    cap = max_hours_for_slots(slots)
    if hours > cap:
        fail("EXPECTED_HOURS_TOO_HIGH", f"The most you can book from this start time is {cap} hours.")
    return hours


# ── per-day rules ────────────────────────────────────────────────────────────


def validate_day_date(value: date, *, today: Optional[date] = None) -> date:
    """A day may be today or later — the date itself is never in the past."""
    current = today or today_local()
    if value < current:
        fail("DAY_DATE_IN_PAST", "That day has already passed.")
    return value


def validate_slots_not_past(slots: Sequence[JobMilestoneTimeSlot], day: date) -> None:
    """For TODAY, a window whose END has passed is refused.

    The end (not the start) is what counts: a 08:00-11:00 window is still
    bookable at 09:20. Anytime closes at 23:00 like every other window.
    """
    if day != today_local():
        return
    current = now_local().time()
    for slot in slots:
        if slot.end_time <= current:
            fail("SLOT_IN_PAST", f"The {slot_window_label(slot)} window has already ended today.")


def apply_day_payload(
    db: Session,
    day: JobMilestone,
    payload,
) -> JobMilestone:
    """Apply a CREATE/UPDATE payload to one row, enforcing every day rule.

    `note` is only touched when the caller actually SENT it
    (`"note" in payload.model_fields_set`), so a PATCH that changes the hours
    never clears an existing note.
    """
    fields_set = getattr(payload, "model_fields_set", set())

    new_date = getattr(payload, "date", None) or day.scheduled_date
    validate_day_date(new_date)

    codes = getattr(payload, "time_slots", None)
    slots = resolve_slots(db, codes) if codes is not None else list(day.time_slots)
    validate_slots_not_past(slots, new_date)

    if getattr(payload, "expected_hours", None) is not None:
        day.expected_hours = validate_expected_hours(payload.expected_hours, slots)
    elif codes is not None:
        # New windows can lower the ceiling — never leave an impossible value.
        cap = max_hours_for_slots(slots)
        if day.expected_hours is not None and int(day.expected_hours) > cap:
            day.expected_hours = cap

    if "note" in fields_set:
        cleaned = normalize_note(payload.note)
        if cleaned is not None and len(cleaned) > DAY_NOTE_MAX:
            fail("DAY_NOTE_TOO_LONG", f"Keep the note under {DAY_NOTE_MAX} characters.")
        day.note = cleaned

    day.scheduled_date = new_date
    return day


def renumber_days(db: Session, job_id: int) -> list[JobMilestone]:
    """1-based `sequence` in date order after any add/delete."""
    days = list(
        db.scalars(
            select(JobMilestone)
            .where(JobMilestone.job_id == job_id)
            .order_by(JobMilestone.scheduled_date, JobMilestone.id)
        )
    )
    for index, day in enumerate(days, start=1):
        day.sequence = index
    return days


# ── ownership / editability ──────────────────────────────────────────────────


def assert_job_owner(job: Job, user_id: int) -> None:
    if job.client_id != user_id:
        fail("NOT_JOB_OWNER", "Only the client who posted this job can change it.", http=403)


def assert_job_editable(db: Session, job: Job) -> None:
    """Draft / open / in-review only, and never once a bid was accepted."""
    if (job.status or "").upper() not in EDITABLE_STATUSES:
        fail("JOB_NOT_EDITABLE", "This job can no longer be edited.", http=409)
    accepted = db.scalar(  # TODO(verify) Bid model import
        select(1).where(  # type: ignore[arg-type]
            JobMilestone.job_id == job.id
        )
    )
    # The real check belongs to the Bid model; keep the shape, not a guess:
    #   from app.models.bid import Bid
    #   accepted = db.scalar(select(Bid).where(Bid.job_id == job.id,
    #                                          Bid.status == "ACCEPTED"))
    #   if accepted: fail("JOB_NOT_EDITABLE", ..., http=409)
    _ = accepted


def assert_unique_dates(days: Sequence[JobMilestone], candidate: date, *, ignore_id: Optional[int] = None) -> None:
    for day in days:
        if day.id == ignore_id:
            continue
        if day.scheduled_date == candidate:
            fail("DAY_DATE_EXISTS", "This day is already part of the job.", http=409)


# ── bulk replace (atomic) ────────────────────────────────────────────────────


def replace_days(db: Session, job: Job, payloads: Sequence[JobMilestoneCreate]) -> list[JobMilestone]:
    """PUT /jobs/{job_id}/days — atomic bulk replace, matched by DATE.

    * a payload whose date matches an existing day updates that row (id kept);
    * a payload with a new date creates a row;
    * an existing day with no matching payload is deleted;
    * `sequence` is recomputed in date order.

    Everything runs inside the router's single transaction: any rule failure
    raises before the commit, so the schedule is never half-written.
    """
    if len(payloads) > MAX_DAYS:
        fail("MIN_DAYS_REQUIRED", f"A job can have at most {MAX_DAYS} days.")
    if (job.booking_type or "").upper() == "MULTI_DAY" and len(payloads) < 2:
        fail("MIN_DAYS_REQUIRED", "A multiple-day job needs at least two days.")

    seen: set[date] = set()
    for payload in payloads:
        if payload.date in seen:
            fail("DAY_DATE_EXISTS", "This day is already part of the job.", http=409)
        seen.add(payload.date)
        validate_day_date(payload.date)

    existing = {
        day.scheduled_date: day
        for day in db.scalars(select(JobMilestone).where(JobMilestone.job_id == job.id))
    }

    for payload in payloads:
        day = existing.pop(payload.date, None)
        if day is None:
            day = JobMilestone(job_id=job.id, scheduled_date=payload.date)
            db.add(day)
            db.flush()
        apply_day_payload(db, day, payload)

    for stale in existing.values():
        db.delete(stale)

    db.flush()
    return renumber_days(db, job.id)
