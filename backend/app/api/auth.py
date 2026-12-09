from datetime import datetime, timedelta, timezone
from typing import Annotated

import jwt
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import DUMMY_HASH, create_access_token, password_hash
from app.db.session import get_db
from app.models import LoginFailure, User
from app.schemas.auth import AccountDeletion, AuthResponse, Credentials, PasswordChange, ProfileUpdate, Registration, UserResponse
from app.services.account_emails import send_verification

router = APIRouter(prefix="/auth", tags=["auth"])
bearer = HTTPBearer(auto_error=False)


class PasswordRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def safe_handler(request):
            try:
                return await handler(request)
            except RequestValidationError:
                return JSONResponse(status_code=422, content={"detail": "Invalid request"})

        return safe_handler


password_router = APIRouter(route_class=PasswordRoute)


def unauthorized(detail: str = "Invalid or missing credentials") -> HTTPException:
    return HTTPException(status.HTTP_401_UNAUTHORIZED, detail, headers={"WWW-Authenticate": "Bearer"})


def current_user(
    db: Annotated[Session, Depends(get_db)],
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> User:
    if credentials is None:
        raise unauthorized()
    try:
        payload = jwt.decode(
            credentials.credentials, settings.jwt_secret.get_secret_value(),
            algorithms=["HS256"], options={"require": ["sub", "ver", "exp", "iat"]},
        )
        subject = payload["sub"]
        if not isinstance(subject, str) or not subject.isascii() or not subject.isdecimal() or len(subject) > 10:
            raise ValueError("Invalid subject")
        user = db.get(User, int(subject))
    except (jwt.InvalidTokenError, ValueError, OverflowError):
        raise unauthorized()
    # A token from before the last password change is refused.
    if user is None or payload["ver"] != user.token_version:
        raise unauthorized()
    return user


# Slow down password guessing: after this many wrong passwords within FAILURE_WINDOW, for one email
# or from one address, login answers 429 until the oldest failure is out of the window.
MAX_FAILURES_PER_EMAIL = 5
MAX_FAILURES_PER_IP = 20
FAILURE_WINDOW = timedelta(minutes=15)


def utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def client_ip(request: Request) -> str:
    # On Lambda, Mangum fills this from the Function URL's sourceIp.
    return request.client.host if request.client else "unknown"


def too_many_failures(db: Session, email: str, ip: str) -> bool:
    since = utc_now() - FAILURE_WINDOW
    recent = select(func.count()).select_from(LoginFailure).where(LoginFailure.created_at >= since)
    return (
        db.scalar(recent.where(LoginFailure.email == email)) >= MAX_FAILURES_PER_EMAIL
        or db.scalar(recent.where(LoginFailure.ip == ip)) >= MAX_FAILURES_PER_IP
    )


def record_failure(db: Session, email: str, ip: str) -> None:
    now = utc_now()
    db.execute(delete(LoginFailure).where(LoginFailure.created_at < now - FAILURE_WINDOW))  # forget old ones
    db.add(LoginFailure(email=email, ip=ip, created_at=now))
    db.commit()


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(data: Registration, db: Annotated[Session, Depends(get_db)]) -> AuthResponse:
    user = User(first_name=data.first_name, last_name=data.last_name, email=data.email,
                password_hash=password_hash.hash(data.password))
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        if db.scalar(select(User).where(User.email == data.email)) is not None:
            raise HTTPException(status.HTTP_409_CONFLICT, "Email already registered")
        raise
    db.refresh(user)
    send_verification(db, user)  # best effort: a failed email does not undo the account
    return AuthResponse(user=UserResponse.model_validate(user), token=create_access_token(user))


@router.post("/login", response_model=AuthResponse)
def login(data: Credentials, request: Request, db: Annotated[Session, Depends(get_db)]) -> AuthResponse:
    ip = client_ip(request)
    if too_many_failures(db, data.email, ip):
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS, "Too many failed attempts. Try again in 15 minutes.",
            headers={"Retry-After": str(int(FAILURE_WINDOW.total_seconds()))},
        )
    user = db.scalar(select(User).where(User.email == data.email))
    stored = user.password_hash if user and user.password_hash else DUMMY_HASH  # same time either way
    valid = password_hash.verify(data.password, stored) and stored is not DUMMY_HASH
    if user is None or not valid:
        record_failure(db, data.email, ip)
        raise unauthorized("Invalid email or password")
    db.execute(delete(LoginFailure).where(LoginFailure.email == data.email))  # a success clears the count
    db.commit()
    if settings.require_email_verification and not user.email_verified:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Confirm your email first: open the link we sent you.")
    return AuthResponse(user=UserResponse.model_validate(user), token=create_access_token(user))


@router.get("/me", response_model=UserResponse)
def me(user: Annotated[User, Depends(current_user)]) -> User:
    return user


@router.patch("/me", response_model=UserResponse)
def update_me(data: ProfileUpdate, user: Annotated[User, Depends(current_user)], db: Annotated[Session, Depends(get_db)]) -> User:
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(user, field, value)
    db.commit()
    db.refresh(user)
    return user


@password_router.post("/change-password", response_model=AuthResponse)
def change_password(data: PasswordChange, user: Annotated[User, Depends(current_user)], db: Annotated[Session, Depends(get_db)]) -> AuthResponse:
    """Signs out every other session: their tokens stop working. The response carries a new token for this one."""
    if not user.password_hash or not password_hash.verify(data.current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid credentials")
    user.password_hash = password_hash.hash(data.new_password)
    user.token_version += 1
    db.commit()
    db.refresh(user)
    return AuthResponse(user=UserResponse.model_validate(user), token=create_access_token(user))


@password_router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(data: AccountDeletion, user: Annotated[User, Depends(current_user)], db: Annotated[Session, Depends(get_db)]) -> None:
    """Deletes the account for good, with its favourites and preferences. The password confirms it
    (accounts made with Google sign-in have no password: the sign-in token is enough)."""
    if user.password_hash and not (data.password and password_hash.verify(data.password, user.password_hash)):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid credentials")
    db.delete(user)
    db.commit()


router.include_router(password_router)