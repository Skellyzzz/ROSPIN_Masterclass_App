from datetime import datetime

from sqlalchemy import DateTime, Integer, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    first_name: Mapped[str] = mapped_column(String(100), nullable=False)
    last_name: Mapped[str] = mapped_column(String(100), nullable=False)
    email: Mapped[str] = mapped_column(String(320), nullable=False, unique=True)
    # None for an account made with Google sign-in that never set a password.
    password_hash: Mapped[str | None] = mapped_column(String(255))
    # Google's id for the person ("sub"), once they signed in with Google; stays the same if their email changes.
    google_sub: Mapped[str | None] = mapped_column(String(255), unique=True)
    # Written into every login token; raising it (on a password change) makes all older tokens invalid.
    token_version: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default=text("0"))
    # When the owner proved the address is theirs (confirmation link, password reset link, or Google). UTC.
    email_verified_at: Mapped[datetime | None] = mapped_column(DateTime)

    @property
    def email_verified(self) -> bool:
        return self.email_verified_at is not None

    @property
    def has_password(self) -> bool:
        return self.password_hash is not None  # False for accounts made with Google sign-in