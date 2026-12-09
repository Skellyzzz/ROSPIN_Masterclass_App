"""Email confirmation and password reset. The links in the emails carry signed tokens (core/security.py)."""
from typing import Annotated

import jwt
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.api.auth import PasswordRoute, current_user
from app.core.security import create_access_token, password_hash, read_link_token
from app.db.session import get_db
from app.models import LoginFailure, User
from app.schemas.auth import AuthResponse, EmailOnly, LinkToken, PasswordReset, UserResponse
from app.services import account_emails
from app.services.account_emails import utc_now

router = APIRouter(prefix="/auth", tags=["auth"])
# Same as change-password: a validation error must not echo the new password back.
password_router = APIRouter(route_class=PasswordRoute)

Db = Annotated[Session, Depends(get_db)]
INVALID_LINK = "This link is invalid or has expired. Ask for a new one."


def user_from_link(db: Session, token: str, purpose: str) -> tuple[User, dict]:
    try:
        claims = read_link_token(token, purpose)
        user = db.get(User, int(claims["sub"]))
    except (jwt.PyJWTError, ValueError, OverflowError):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, INVALID_LINK)
    if user is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, INVALID_LINK)
    return user, claims


@router.post("/verify-email", status_code=status.HTTP_204_NO_CONTENT)
def verify_email(data: LinkToken, db: Db) -> None:
    """Confirm the email address with the token from the confirmation link. Opening it twice is fine."""
    user, claims = user_from_link(db, data.token, "verify-email")
    if claims.get("email") != user.email:  # the account's address changed since the email was sent
        raise HTTPException(status.HTTP_400_BAD_REQUEST, INVALID_LINK)
    if user.email_verified_at is None:
        user.email_verified_at = utc_now()
        db.commit()


@router.post("/resend-verification", status_code=status.HTTP_204_NO_CONTENT)
def resend_verification(user: Annotated[User, Depends(current_user)], db: Db) -> None:
    """Send the confirmation email again (at most 3 an hour; nothing if already confirmed)."""
    account_emails.send_verification(db, user)


@router.post("/forgot-password", status_code=status.HTTP_202_ACCEPTED)
def forgot_password(data: EmailOnly, db: Db) -> dict:
    """Email a reset link if an account has this address. The answer is the same either way, so it does not
    tell anyone which addresses have accounts."""
    user = db.scalar(select(User).where(User.email == data.email))
    if user is not None:
        account_emails.send_password_reset(db, user)
    return {"detail": "If an account uses this email, we sent it a link to reset the password."}


@password_router.post("/reset-password", response_model=AuthResponse)
def reset_password(data: PasswordReset, db: Db) -> AuthResponse:
    """Set a new password with the token from the reset link, and sign in. Every other session ends, and
    the link stops working (the token version goes up)."""
    user, claims = user_from_link(db, data.token, "reset-password")
    if claims.get("ver") != user.token_version:  # already used, or the password changed since
        raise HTTPException(status.HTTP_400_BAD_REQUEST, INVALID_LINK)
    user.password_hash = password_hash.hash(data.new_password)
    user.token_version += 1
    if user.email_verified_at is None:  # opening the link proved the address is theirs
        user.email_verified_at = utc_now()
    db.execute(delete(LoginFailure).where(LoginFailure.email == user.email))
    db.commit()
    db.refresh(user)
    return AuthResponse(user=UserResponse.model_validate(user), token=create_access_token(user))


router.include_router(password_router)
