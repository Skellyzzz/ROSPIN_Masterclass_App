from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Favorite(Base):
    """A spot a user saved.

    spot_id has no foreign key on purpose: scripts/import_spots.py deletes the spots a new pipeline run
    no longer finds, which a foreign key would block. A favourite of a deleted spot is no longer listed.
    Spot ids stay the same across imports (see Spot.id).
    """

    __tablename__ = "favorites"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    spot_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
