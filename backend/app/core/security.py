from datetime import datetime, timedelta, timezone

import jwt
from pwdlib import PasswordHash

from app.core.config import settings
from app.models.user import User

password_hash = PasswordHash.recommended()
DUMMY_HASH = password_hash.hash("not-a-real-password")


# Tokens put in email links. Each has its own audience, so a link token is never accepted as a login token
# (current_user refuses any token with an audience) and a confirmation link cannot reset a password.
LINK_AUDIENCE = {"verify-email": "divespot-api:verify-email", "reset-password": "divespot-api:reset-password"}
LINK_MINUTES = {"verify-email": 24 * 60, "reset-password": 30}


def create_link_token(user: User, purpose: str) -> str:
    now = datetime.now(timezone.utc)
    claims = {"sub": str(user.id), "aud": LINK_AUDIENCE[purpose], "iat": now,
              "exp": now + timedelta(minutes=LINK_MINUTES[purpose])}
    if purpose == "verify-email":
        claims["email"] = user.email  # confirms this address, not whatever the account has later
    else:
        claims["ver"] = user.token_version  # used once: a reset raises the version and kills the link
    return jwt.encode(claims, settings.jwt_secret.get_secret_value(), algorithm="HS256")


def read_link_token(token: str, purpose: str) -> dict:
    """The claims of a valid link token for this purpose; jwt.PyJWTError otherwise."""
    return jwt.decode(token, settings.jwt_secret.get_secret_value(), algorithms=["HS256"],
                      audience=LINK_AUDIENCE[purpose], options={"require": ["sub", "aud", "exp", "iat"]})


def create_access_token(user: User) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {
            "sub": str(user.id),
            "ver": user.token_version,  # older versions are refused, see current_user in api/auth.py
            "iat": now,
            "exp": now + timedelta(minutes=settings.jwt_access_token_minutes),
        },
        settings.jwt_secret.get_secret_value(),
        algorithm="HS256",
    )