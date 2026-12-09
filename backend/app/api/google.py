"""Google sign-in, second half: the API trusts the assertion made by the verifier function (google_verify/),
which checked the Google ID token. This function cannot check it itself: it has no internet in the VPC."""
from datetime import datetime, timezone
from typing import Annotated

import jwt
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.auth import unauthorized
from app.core.config import settings
from app.core.security import create_access_token
from app.db.session import get_db
from app.models import User
from app.schemas.auth import AuthResponse, GoogleSignIn, UserResponse

router = APIRouter(prefix="/auth", tags=["auth"])

# Must match google_verify/verify.py.
ASSERTION_AUDIENCE = "divespot-api:google-sign-in"


def read_assertion(assertion: str) -> dict:
    if settings.google_assertion_secret is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Google sign-in is not configured")
    try:
        claims = jwt.decode(
            assertion, settings.google_assertion_secret.get_secret_value(), algorithms=["HS256"],
            audience=ASSERTION_AUDIENCE, options={"require": ["sub", "email", "exp", "iat", "aud"]},
        )
    except jwt.PyJWTError:
        raise unauthorized("Invalid Google sign-in")
    if not all(isinstance(claims[k], str) and claims[k] for k in ("sub", "email")):
        raise unauthorized("Invalid Google sign-in")
    return claims


def find_or_create(db: Session, claims: dict) -> User:
    """The account for this Google person: by Google id, else by email (then linked), else a new one."""
    user = db.scalar(select(User).where(User.google_sub == claims["sub"]))
    if user is not None:
        return user
    user = db.scalar(select(User).where(User.email == claims["email"]))
    now = datetime.now(timezone.utc).replace(tzinfo=None)  # Google verified the address
    if user is not None:
        if user.google_sub is not None:  # the email now belongs to another Google account
            raise HTTPException(status.HTTP_409_CONFLICT, "This email is linked to a different Google account")
        # Google verified the email, so this person owns it: link the account they already have.
        user.google_sub = claims["sub"]
        user.email_verified_at = user.email_verified_at or now
        return user
    first_name = (claims.get("given_name") or claims["email"].split("@")[0])[:100]
    last_name = (claims.get("family_name") or "")[:100]
    user = User(first_name=first_name, last_name=last_name, email=claims["email"], google_sub=claims["sub"],
                email_verified_at=now)
    db.add(user)
    return user


@router.post("/google", response_model=AuthResponse)
def google_sign_in(data: GoogleSignIn, db: Annotated[Session, Depends(get_db)]) -> AuthResponse:
    """Sign in (or sign up) with Google. Takes the assertion from the Google verifier function."""
    claims = read_assertion(data.assertion)
    user = find_or_create(db, claims)
    try:
        db.commit()
    except IntegrityError:  # the same person signing in twice at the same moment: use the account just made
        db.rollback()
        user = find_or_create(db, claims)
        db.commit()
    db.refresh(user)
    return AuthResponse(user=UserResponse.model_validate(user), token=create_access_token(user))
