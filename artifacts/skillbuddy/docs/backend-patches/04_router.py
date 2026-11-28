"""
04 — Router: the `days` surface, the note endpoints, the slot metadata view and
the bids response additions.

Target files (TODO(verify)):
  app/routers/jobs.py  → the /jobs/{job_id}/days + note endpoints, and `days`
                         on GET /jobs/{job_id}
  app/routers/meta.py  → GET /meta/time-slots
  app/routers/bids.py  → the `bidding` block + `server_time` + `arrivals`

Existing operations (accept, reject, favourite, withdraw, restart-timer, the
milestone PATCH/PUT/DELETE) are NOT redefined here — they already work.
"""

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db  # TODO(verify)
from app.models.job import Job, JobMilestone  # TODO(verify)
from app.models.user import User  # TODO(verify)
from app.schemas.bid import BiddingInfo, JobBidsResponse
from app.schemas.job import (
    DAY_NOTE_MAX,
    DeleteDayResponse,
    JobDayResponse,
    JobDaysReplaceRequest,
    JobMilestoneCreate,
    JobMilestoneUpdate,
    TimeSlotMeta,
    TimeSlotMetaResponse,
)
from app.services import job_days as service

router = APIRouter(prefix="/jobs", tags=["Jobs"])
meta_router = APIRouter(prefix="/meta", tags=["Meta"])


# ── helpers ──────────────────────────────────────────────────────────────────


def _job_or_404(db: Session, job_id: int) -> Job:
    job = db.get(Job, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found.")
    return job


def _owned_job(db: Session, job_id: int, user: User) -> Job:
    job = _job_or_404(db, job_id)
    service.assert_job_owner(job, user.id)
    return job


def _day_or_404(db: Session, job_id: int, day_id: int) -> JobMilestone:
    day = db.get(JobMilestone, day_id)
    if day is None or day.job_id != job_id:
        raise HTTPException(status_code=404, detail="Day not found.")
    return day


# ── reads ────────────────────────────────────────────────────────────────────


@router.get("/{job_id}/days", response_model=list[JobDayResponse])
def list_days(
    job_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Every day of a job, in date order.

    Readable by the owner AND by a provider who bid on it (they must see the
    per-day note); everyone else gets 404 so the endpoint leaks no existence.
    """
    job = _job_or_404(db, job_id)
    if not _can_read(db, job, user):
        raise HTTPException(status_code=404, detail="Job not found.")
    return service.renumber_days(db, job.id)


# ── writes ───────────────────────────────────────────────────────────────────


@router.post("/{job_id}/days", response_model=JobDayResponse, status_code=201)
def create_day(
    job_id: int,
    payload: JobMilestoneCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    job = _owned_job(db, job_id, user)
    service.assert_job_editable(db, job)

    days = list(db.scalars(select(JobMilestone).where(JobMilestone.job_id == job.id)))
    if len(days) >= service.MAX_DAYS:
        raise HTTPException(status_code=422, detail="MIN_DAYS_REQUIRED: a job can have at most 7 days.")
    service.assert_unique_dates(days, payload.date)

    day = JobMilestone(job_id=job.id, scheduled_date=payload.date)
    db.add(day)
    db.flush()
    service.apply_day_payload(db, day, payload)
    service.renumber_days(db, job.id)
    db.commit()
    db.refresh(day)
    return day


@router.patch("/{job_id}/days/{day_id}", response_model=JobDayResponse)
def update_day(
    job_id: int,
    day_id: int,
    payload: JobMilestoneUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Partial edit — the missing "Edit Day" API the app needed.

    `PATCH /jobs/{id}/milestones/{milestone_id}` keeps working exactly as before;
    this is the same operation under the client's vocabulary, with `note`.
    """
    job = _owned_job(db, job_id, user)
    service.assert_job_editable(db, job)
    day = _day_or_404(db, job_id, day_id)

    if "date" in payload.model_fields_set and payload.date is not None:
        days = list(db.scalars(select(JobMilestone).where(JobMilestone.job_id == job.id)))
        service.assert_unique_dates(days, payload.date, ignore_id=day.id)

    service.apply_day_payload(db, day, payload)
    service.renumber_days(db, job.id)
    db.commit()
    db.refresh(day)
    return day


@router.put("/{job_id}/days/{day_id}/slots", response_model=JobDayResponse)
def replace_day_slots(
    job_id: int,
    day_id: int,
    payload: JobMilestoneUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Replace the whole slot set for one day (not a delta)."""
    if payload.time_slots is None:
        raise HTTPException(status_code=422, detail="SLOT_REQUIRED: send the slot codes.")
    return update_day(job_id, day_id, payload, db, user)


@router.put("/{job_id}/days/{day_id}/note", response_model=JobDayResponse)
def set_day_note(
    job_id: int,
    day_id: int,
    payload: JobMilestoneUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Set or replace one day's client note (max 500 characters)."""
    if "note" not in payload.model_fields_set:
        raise HTTPException(status_code=422, detail="DAY_NOTE_TOO_LONG: send a note.")
    return update_day(job_id, day_id, payload, db, user)


@router.delete("/{job_id}/days/{day_id}/note", response_model=JobDayResponse)
def clear_day_note(
    job_id: int,
    day_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    job = _owned_job(db, job_id, user)
    service.assert_job_editable(db, job)
    day = _day_or_404(db, job_id, day_id)
    day.note = None
    db.commit()
    db.refresh(day)
    return day


@router.delete("/{job_id}/days/{day_id}", response_model=DeleteDayResponse)
def delete_day(
    job_id: int,
    day_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Remove one day; the job keeps at least one, and the rest are renumbered."""
    job = _owned_job(db, job_id, user)
    service.assert_job_editable(db, job)
    day = _day_or_404(db, job_id, day_id)

    remaining = [
        row for row in db.scalars(select(JobMilestone).where(JobMilestone.job_id == job.id))
        if row.id != day.id
    ]
    if not remaining:
        raise HTTPException(status_code=409, detail="JOB_NOT_EDITABLE: a job needs at least one day.")

    db.delete(day)
    db.flush()
    days = service.renumber_days(db, job.id)
    db.commit()
    return {"deleted_id": day_id, "days": days}


@router.put("/{job_id}/days", response_model=list[JobDayResponse])
def replace_days(
    job_id: int,
    payload: JobDaysReplaceRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Atomic bulk replace for the draft/post wizard — all or nothing."""
    job = _owned_job(db, job_id, user)
    service.assert_job_editable(db, job)
    days = service.replace_days(db, job, payload.days)
    db.commit()
    return days


# ── slot metadata ────────────────────────────────────────────────────────────


@meta_router.get("/time-slots", response_model=TimeSlotMetaResponse)
def time_slot_meta(db: Session = Depends(get_db)):
    """The catalogue the client renders, with its own limits and timezone.

    Extra operation only — `GET /api/v1/time-slots` stays exactly as it is, so
    the shipped app is unaffected.
    """
    slots = [
        TimeSlotMeta(
            code=slot.code,
            start=slot.start_time.strftime("%H:%M"),
            end=slot.end_time.strftime("%H:%M"),
            is_anytime=service.is_anytime(slot),
            sort_order=slot.sort_order,
        )
        for slot in service.load_slot_catalogue(db)
    ]
    return TimeSlotMetaResponse(slots=slots, note_max_length=DAY_NOTE_MAX)


# ── bids: the bidding block ──────────────────────────────────────────────────


def build_bidding_info(job: Job, *, now: Optional[datetime] = None) -> BiddingInfo:
    """`server_time` is the countdown's anchor — never the phone's clock."""
    current = now or service.now_local()
    return BiddingInfo(
        closes_at=job.bidding_ends_at,
        server_time=current,
        restarts_used=job.timer_restart_count or 0,
        restarts_max=service.MAX_BID_RESTARTS,
    )


def build_job_bids_response(db: Session, job: Job, *, user: User) -> JobBidsResponse:
    """Existing recommended/other_offers/favourites split + the new block.

    `arrivals` on each bid is assembled from the stored BidMilestone rows:
      day_id                → milestone.id
      day_number            → milestone.sequence
      proposed_arrival_at   → milestone.arrival_at (already a tz-aware datetime)
      slot_window           → the matched TimeSlot's "HH:MM-HH:MM"
    """
    from app.services.bids import list_bids_for_job  # TODO(verify) existing service

    recommended, others, favourites, total = list_bids_for_job(db, job, user)
    return JobBidsResponse(
        job_id=job.id,
        recommended=recommended,
        other_offers=others,
        favourites=favourites,
        total_bids=total,
        bidding=build_bidding_info(job),
        server_time=service.now_local(),
    )
