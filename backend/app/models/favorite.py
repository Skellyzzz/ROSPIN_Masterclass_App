from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Favorite(Base):
    """A spot a user saved.

    spot_id has no foreign key on purpose: scripts/import_spots.py deletes and re-inserts every spot,
    which a foreign key would block (or, with ON DELETE CASCADE, would wipe every favourite).
    Spot ids are the pipeline's numbers and stay the same across imports.
    """

    __tablename__ = "favorites"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    spot_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
