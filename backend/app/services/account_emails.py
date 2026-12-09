"""The confirmation and password-reset emails: their text, their links, and how many an address may get."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.email import send_email
from app.core.security import LINK_MINUTES, create_link_token
from app.models import EmailSend, User

MAX_PER_HOUR = 3  # per address and kind: stops anyone using the app to flood someone's inbox
WINDOW = timedelta(hours=1)


def utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def allowed(db: Session, email: str, kind: str) -> bool:
    """Records one send and says whether it may go out; old records are dropped on the way."""
    now = utc_now()
    db.execute(delete(EmailSend).where(EmailSend.created_at < now - WINDOW))
    sent = db.scalar(select(func.count()).select_from(EmailSend).where(
        EmailSend.email == email, EmailSend.kind == kind, EmailSend.created_at >= now - WINDOW))
    if sent >= MAX_PER_HOUR:
        db.commit()
        return False
    db.add(EmailSend(email=email, kind=kind, created_at=now))
    db.commit()
    return True


def send_verification(db: Session, user: User) -> bool:
    if user.email_verified or not allowed(db, user.email, "verify-email"):
        return False
    link = f"{settings.frontend_url}/verify-email?token={create_link_token(user, 'verify-email')}"
    hours = LINK_MINUTES["verify-email"] // 60
    return send_email(user.email, "Confirm your email for Dive Spot Finder", f"""Hi {user.first_name},

Please confirm that this is your email address by opening this link:

{link}

The link works for {hours} hours. If you did not create a Dive Spot Finder account, you can ignore this email.

Dive Spot Finder
""")


def send_password_reset(db: Session, user: User) -> bool:
    if not allowed(db, user.email, "reset-password"):
        return False
    link = f"{settings.frontend_url}/reset-password?token={create_link_token(user, 'reset-password')}"
    minutes = LINK_MINUTES["reset-password"]
    return send_email(user.email, "Reset your Dive Spot Finder password", f"""Hi {user.first_name},

Someone (hopefully you) asked to reset the password of your Dive Spot Finder account. To choose a new one, open:

{link}

The link works once, for {minutes} minutes. If you did not ask for this, ignore this email: your password stays the same.

Dive Spot Finder
""")
