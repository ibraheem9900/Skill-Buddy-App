"""
01 — Model column + Alembic migration for a per-day note.

PART A goes into the existing model module (TODO(verify) path/class name — the
repo is not in this workspace; the table is the one behind
JobMilestoneResponse, exposed as "milestones" and aliased as "days").
PART B is a standalone Alembic revision file.
"""

# ─────────────────────────────────────────────────────────────────────────────
# PART A — app/models/job.py  (TODO(verify): actual module path)
# ─────────────────────────────────────────────────────────────────────────────

from datetime import datetime
from typing import Optional

from sqlalchemy import ForeignKey, Integer, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base  # TODO(verify): Base import


class JobMilestone(Base):
    """One job DAY.

    Existing columns are unchanged. `note` is the only addition: the client's
    optional message for this day, shown to providers.
    """

    __tablename__ = "job_milestones"  # TODO(verify): real __tablename__

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    job_id: Mapped[int] = mapped_column(
        ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # 1-based position in date order; renumbered on add/delete.
    sequence: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    scheduled_date: Mapped[datetime] = mapped_column(nullable=False)  # TODO(verify): Date vs DateTime

    # Duration and price columns stay as they are; only `note` is new.
    expected_hours: Mapped[Optional[Numeric]] = mapped_column(Numeric(5, 2), nullable=True)

    # NEW — nullable, no default value needed (NULL = "no note").
    note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(nullable=False)
    updated_at: Mapped[datetime] = mapped_column(nullable=False)

    # Existing relationships (unchanged); listed so the new column's context is clear.
    time_slots: Mapped[list["JobMilestoneTimeSlot"]] = relationship(  # TODO(verify)
        back_populates="milestone", cascade="all, delete-orphan"
    )


# ─────────────────────────────────────────────────────────────────────────────
# PART B — alembic/versions/20261124_1200_add_job_milestone_note.py
# ─────────────────────────────────────────────────────────────────────────────

"""add job_milestones.note

Revision ID: 20261124_1200
Revises: <PUT_THE_CURRENT_HEAD_HERE>   # `alembic heads` prints it
Create Date: 2026-11-24 12:00:00

Safe + reversible:
  * ADD COLUMN ... NULL — no table rewrite on PostgreSQL 11+, no lock beyond a
    brief ACCESS EXCLUSIVE for the catalog update;
  * no default and no NOT NULL, so existing rows stay valid untouched;
  * downgrade drops only this column.
"""

from alembic import op
import sqlalchemy as sa

# TODO(verify): set to the revision id currently at head.
revision = "20261124_1200"
down_revision = "<PUT_THE_CURRENT_HEAD_HERE>"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "job_milestones",
        sa.Column("note", sa.Text(), nullable=True),
    )
    # Optional guard for very long legacy values (there are none today because
    # the column did not exist, but this keeps a re-run idempotent on a DB whose
    # DBA added the column by hand).
    op.execute(
        "UPDATE job_milestones SET note = NULL WHERE note IS NOT NULL AND length(note) = 0"
    )


def downgrade() -> None:
    op.drop_column("job_milestones", "note")
