"""
02 — Pydantic schemas: writable day note, day aliases, bidding block, bid
contract additions.

Target files (TODO(verify) — the repo is not in this workspace):
  app/schemas/job.py   → JobMilestoneCreate / JobMilestoneUpdate / JobMilestoneResponse
  app/schemas/bid.py   → BidProviderSummary / BidResponse / JobBidsResponse

Everything is ADDITIVE: no existing field is renamed or removed, so the current
app keeps working unchanged.
"""

from datetime import date, datetime, time
from decimal import Decimal
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator

# ═════════════════════════════════════════════════════════════════════════════
# app/schemas/job.py
# ═════════════════════════════════════════════════════════════════════════════

DAY_NOTE_MAX = 500


def normalize_note(raw: Optional[str]) -> Optional[str]:
    """Trim, strip control characters (keep \\n and \\t), collapse blank lines.

    Mirrors lib/dayApi.normalizeDayNote in the mobile app so the same text round
    trips. Returns None for an all-whitespace note.
    """
    if raw is None:
        return None
    cleaned = "".join(
        ch for ch in raw.replace("\r\n", "\n").replace("\r", "\n")
        if ch in "\n\t" or ord(ch) >= 32
    )
    lines = [line.rstrip(" \t") for line in cleaned.split("\n")]
    while lines and lines[-1] == "":
        lines.pop()
    while lines and lines[0] == "":
        lines.pop(0)
    text = "\n".join(lines)
    # Collapse 3+ newlines into a blank line (never more).
    while "\n\n\n" in text:
        text = text.replace("\n\n\n", "\n\n")
    return text or None


class DayNoteMixin(BaseModel):
    """The note is optional everywhere; an empty string means "no note"."""

    note: Optional[str] = Field(default=None, max_length=DAY_NOTE_MAX)

    @field_validator("note")
    @classmethod
    def _clean(cls, value: Optional[str]) -> Optional[str]:
        return normalize_note(value)


class JobMilestoneCreate(DayNoteMixin):
    """One booked day. Unchanged except for the new optional `note`."""

    date: date
    time_slots: list[str] = Field(min_length=1)
    expected_hours: Optional[Decimal] = Field(default=None, gt=0, le=24)


class JobMilestoneUpdate(DayNoteMixin):
    """PATCH body: only the fields sent are changed.

    `note` is the addition. Sending `note: null` CLEARS it; omitting `note`
    leaves it untouched — which is why the router must check
    `"note" in payload.model_fields_set`, not `payload.note is not None`.
    """

    date: Optional[date] = None
    time_slots: Optional[list[str]] = Field(default=None, min_length=1)
    expected_hours: Optional[Decimal] = Field(default=None, gt=0, le=24)


class JobMilestoneResponse(DayNoteMixin):
    """Existing response — `note` was already declared here (verified)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    sequence: int
    scheduled_date: date
    time_slots: list[Any] = []
    arrival_options: list[str] = []
    expected_hours: Optional[Decimal] = None
    status: str
    created_at: datetime
    updated_at: datetime
    # note: inherited from DayNoteMixin


class JobDayResponse(JobMilestoneResponse):
    """The SAME row under the client's vocabulary.

    The app calls each unit a "Day"; this alias exposes `day_number` (a fixed
    copy of `sequence`) without renaming anything the current client reads.
    """

    @computed_field  # type: ignore[misc]
    @property
    def day_number(self) -> int:
        return self.sequence


class DeleteDayResponse(BaseModel):
    """DELETE /jobs/{job_id}/days/{day_id} — the remaining days, renumbered."""

    deleted_id: int
    days: list[JobDayResponse]


class JobDaysReplaceRequest(BaseModel):
    """PUT /jobs/{job_id}/days — atomic bulk replace for the draft/post wizard."""

    days: list[JobMilestoneCreate] = Field(min_length=1, max_length=7)


class TimeSlotMeta(BaseModel):
    code: str
    start: str  # "08:00"
    end: str  # "11:00"
    is_anytime: bool
    sort_order: int


class TimeSlotMetaResponse(BaseModel):
    """GET /meta/time-slots — the single source of truth, evaluated in Tallinn."""

    slots: list[TimeSlotMeta]
    day_end_time: str = "23:00"
    timezone: str = "Europe/Tallinn"
    note_max_length: int = DAY_NOTE_MAX


# ═════════════════════════════════════════════════════════════════════════════
# app/schemas/bid.py
# ═════════════════════════════════════════════════════════════════════════════

MAX_BID_PRICE = Decimal("100000.00")  # sanity ceiling; the Swagger 1e600 example is invalid
MAX_BID_RESTARTS = 3


class BidProviderSummary(BaseModel):
    """Existing fields kept; the explicit aliases are added for new clients."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    profile_photo_url: Optional[str] = None
    star_rating: float
    badge_count: int
    badge_tier: str
    credibility_score: int
    acceptance_rate: int  # PERCENT, 0–100
    response_time_avg: int  # MINUTES
    total_jobs_completed: int

    @computed_field  # type: ignore[misc]
    @property
    def avatar_url(self) -> Optional[str]:
        """Absolute https URL or None. Relative storage keys are made absolute."""
        url = self.profile_photo_url
        if not url:
            return None
        if url.startswith("http://"):
            return "https://" + url[len("http://"):]
        if url.startswith("https://"):
            return url
        return f"https://api.skillbuddy.zeyshan.com/{url.lstrip('/')}"  # TODO(verify) media base

    @computed_field  # type: ignore[misc]
    @property
    def display_name(self) -> str:
        return self.name

    @computed_field  # type: ignore[misc]
    @property
    def jobs_completed(self) -> int:
        return self.total_jobs_completed

    @computed_field  # type: ignore[misc]
    @property
    def acceptance_rate_percent(self) -> int:
        return max(0, min(100, self.acceptance_rate))

    @computed_field  # type: ignore[misc]
    @property
    def avg_response_time_seconds(self) -> Optional[int]:
        """`response_time_avg` is in MINUTES; None when there is no history."""
        if self.response_time_avg is None or self.response_time_avg <= 0:
            return None
        return int(self.response_time_avg) * 60


class BidArrival(BaseModel):
    """One day's proposed arrival — the client sheet's "Day N · date, time"."""

    day_id: int
    day_number: int
    proposed_arrival_at: datetime  # full ISO 8601 with offset
    slot_window: Optional[str] = None  # "08:00-11:00" when the slot is known


class BiddingInfo(BaseModel):
    closes_at: Optional[datetime]
    server_time: datetime
    restarts_used: int
    restarts_max: int = MAX_BID_RESTARTS


class BidCreateMilestoneInput(BaseModel):
    """Unchanged shape (live schema) — arrival_time is a local "HH:MM"."""

    milestone_id: int
    arrival_time: time
    eta_minutes: int = Field(gt=0, le=1440)
    message: Optional[str] = Field(default=None, max_length=1000)


class BidCreate(BaseModel):
    offered_price: Decimal = Field(gt=0, le=MAX_BID_PRICE, decimal_places=2)
    message: Optional[str] = Field(default=None, max_length=1000)
    milestones: list[BidCreateMilestoneInput] = Field(min_length=1)

    @field_validator("offered_price")
    @classmethod
    def _two_decimals(cls, value: Decimal) -> Decimal:
        if value != value.quantize(Decimal("0.01")):
            raise ValueError("PRICE_INVALID: at most 2 decimals")
        return value


class BidResponse(BaseModel):
    """ADDITIVE fields only; every existing name is preserved."""

    model_config = ConfigDict(from_attributes=True)

    # … existing fields unchanged (id, job_id, provider, offered_price, message,
    #   milestones, status, is_favourite, favourited_at, distance_km, scores,
    #   is_recommended, timestamps …) …

    # NEW fields, filled by the service (build_job_bids_response) — not by the
    # ORM, so they are plain optional fields rather than computed properties.
    arrivals: list[BidArrival] = []
    currency: str = "EUR"
    submitted_at: Optional[datetime] = None  # a copy of created_at, named as the app shows it
    offered_price_cents: Optional[int] = None

    @field_validator("offered_price_cents", mode="before")
    @classmethod
    def _cents_from_price(cls, value, info):
        if value is not None:
            return value
        price = info.data.get("offered_price")
        return int(Decimal(str(price)) * 100) if price is not None else None


class JobBidsResponse(BaseModel):
    job_id: int
    recommended: list[BidResponse]
    other_offers: list[BidResponse]
    favourites: list[BidResponse] = []
    total_bids: int
    # NEW — one block so the client countdown never needs a second request or
    # the phone clock.
    bidding: BiddingInfo
    server_time: datetime
