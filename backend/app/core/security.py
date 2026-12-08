from datetime import datetime, timedelta, timezone

import jwt
from pwdlib import PasswordHash

from app.core.config import settings
from app.models.user import User

password_hash = PasswordHash.recommended()
DUMMY_HASH = password_hash.hash("not-a-real-password")


def create_access_token(user: User, session_id: str | None = None, expires_at: datetime | None = None) -> str:
    now = datetime.now(timezone.utc)
    expiration = min(now + timedelta(minutes=settings.jwt_access_token_minutes), expires_at) if expires_at else now + timedelta(minutes=min(settings.jwt_access_token_minutes, 480))
    return jwt.encode(
        {
            "sub": str(user.id),
            "ver": user.token_version,  # older versions are refused, see current_user in api/auth.py
            "iat": now,
            "exp": expiration,
            **({"sid": session_id} if session_id else {}),
        },
        settings.jwt_secret.get_secret_value(),
        algorithm="HS256",
    )