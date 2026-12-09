from datetime import datetime

from sqlalchemy import DateTime, Index, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class EmailSend(Base):
    """One email sent to an address, kept for an hour to limit how many a single address can be sent."""

    __tablename__ = "email_sends"
    __table_args__ = (Index("ix_email_sends_email_kind_time", "email", "kind", "created_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    kind: Mapped[str] = mapped_column(String(32), nullable=False)  # "verify-email" or "reset-password"
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)  # UTC
