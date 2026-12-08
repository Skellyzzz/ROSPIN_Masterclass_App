from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Float, ForeignKey, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

LEVELS = ("beginner", "intermediate", "advanced")


class UserPreferences(Base):
    """What a user is looking for, one row per user. Empty values mean "no limit"."""

    __tablename__ = "user_preferences"
    __table_args__ = (
        CheckConstraint("level IN ('beginner', 'intermediate', 'advanced')", name="level_known"),
        CheckConstraint("max_height_m > 0", name="max_height_positive"),
        CheckConstraint("max_walk_m >= 0", name="max_walk_not_negative"),
    )

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    level: Mapped[str | None] = mapped_column(Text)
    max_height_m: Mapped[float | None] = mapped_column(Float)  # highest jump the user wants
    max_walk_m: Mapped[float | None] = mapped_column(Float)  # longest walk from parking, metres
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False,
    )
