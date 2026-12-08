from datetime import datetime, timedelta, timezone
import hashlib
import secrets
from typing import Annotated

import jwt
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import DUMMY_HASH, create_access_token, password_hash
from app.db.session import get_db
from app.models import AuthSession, LoginFailure, User
from app.schemas.auth import AccountDeletion, AuthResponse, Credentials, PasswordChange, ProfileUpdate, Registration, UserResponse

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
    if "sid" in payload:
        sid = payload["sid"]
        if not isinstance(sid, str):
            raise unauthorized()
        session = db.get(AuthSession, sid)
        if session is None or session.user_id != user.id or session.token_version != user.token_version or session.expires_at <= utc_now():
            raise unauthorized()
    return user


# Slow down password guessing: after this many wrong passwords within FAILURE_WINDOW, for one email
# or from one address, login answers 429 until the oldest failure is out of the window.
MAX_FAILURES_PER_EMAIL = 5
MAX_FAILURES_PER_IP = 20
FAILURE_WINDOW = timedelta(minutes=15)


def utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def session_response(user: User, session: AuthSession, refresh_token: str, response: Response) -> AuthResponse:
    expiry = session.expires_at.replace(tzinfo=timezone.utc)
    response.set_cookie("refresh_token", refresh_token, max_age=max(0, int((session.expires_at - utc_now()).total_seconds())),
                        httponly=True, secure=settings.refresh_cookie_secure, samesite=settings.refresh_cookie_samesite,
                        path="/api/auth")
    return AuthResponse(user=UserResponse.model_validate(user), token=create_access_token(user, session.id, expiry))


def new_session(db: Session, user: User, response: Response, expires_at: datetime | None = None) -> AuthResponse:
    refresh_token = secrets.token_urlsafe(32)
    session = AuthSession(id=secrets.token_urlsafe(32), user_id=user.id, token_hash=token_hash(refresh_token),
                          token_version=user.token_version, expires_at=expires_at or utc_now() + timedelta(hours=8))
    db.add(session)
    db.commit()
    return session_response(user, session, refresh_token, response)


def validate_origin(request: Request) -> None:
    if request.headers.get("origin") not in settings.cors_origins:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Invalid origin")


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
def register(data: Registration, response: Response, db: Annotated[Session, Depends(get_db)]) -> AuthResponse:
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
    return new_session(db, user, response)


@router.post("/login", response_model=AuthResponse)
def login(data: Credentials, request: Request, response: Response, db: Annotated[Session, Depends(get_db)]) -> AuthResponse:
    ip = client_ip(request)
    if too_many_failures(db, data.email, ip):
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS, "Too many failed attempts. Try again in 15 minutes.",
            headers={"Retry-After": str(int(FAILURE_WINDOW.total_seconds()))},
        )
    user = db.scalar(select(User).where(User.email == data.email))
    valid = password_hash.verify(data.password, user.password_hash if user else DUMMY_HASH)
    if user is None or not valid:
        record_failure(db, data.email, ip)
        raise unauthorized("Invalid email or password")
    db.execute(delete(LoginFailure).where(LoginFailure.email == data.email))  # a success clears the count
    db.commit()
    return new_session(db, user, response)


@password_router.post("/refresh", response_model=AuthResponse)
def refresh(request: Request, response: Response, db: Annotated[Session, Depends(get_db)]) -> AuthResponse:
    validate_origin(request)
    token = request.cookies.get("refresh_token")
    if not token or len(token) > 512:
        raise unauthorized("Invalid refresh token")
    old_hash = token_hash(token)
    new_token = secrets.token_urlsafe(32)
    now = utc_now()
    result = db.execute(
        update(AuthSession).where(AuthSession.token_hash == old_hash, AuthSession.expires_at > now,
                                  AuthSession.user_id.in_(select(User.id).where(User.token_version == AuthSession.token_version)))
        .values(token_hash=token_hash(new_token)).returning(AuthSession.id)
    ).scalar_one_or_none()
    if result is None:
        db.rollback()
        raise unauthorized("Invalid refresh token")
    session = db.get(AuthSession, result)
    user = db.get(User, session.user_id)
    db.commit()
    return session_response(user, session, new_token, response)


@password_router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(request: Request, response: Response, db: Annotated[Session, Depends(get_db)]) -> None:
    validate_origin(request)
    token = request.cookies.get("refresh_token")
    if token and len(token) <= 512:
        db.execute(delete(AuthSession).where(AuthSession.token_hash == token_hash(token)))
    db.commit()
    response.delete_cookie("refresh_token", path="/api/auth", secure=settings.refresh_cookie_secure,
                           httponly=True, samesite=settings.refresh_cookie_samesite)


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
def change_password(data: PasswordChange, response: Response, user: Annotated[User, Depends(current_user)], db: Annotated[Session, Depends(get_db)], credentials: Annotated[HTTPAuthorizationCredentials, Depends(bearer)]) -> AuthResponse:
    """Signs out every other session: their tokens stop working. The response carries a new token for this one."""
    if not password_hash.verify(data.current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid credentials")
    payload = jwt.decode(credentials.credentials, settings.jwt_secret.get_secret_value(), algorithms=["HS256"])
    session = db.get(AuthSession, payload["sid"]) if "sid" in payload else None
    expires_at = session.expires_at if session else datetime.fromtimestamp(payload["exp"], timezone.utc).replace(tzinfo=None)
    user.password_hash = password_hash.hash(data.new_password)
    user.token_version += 1
    db.commit()
    db.refresh(user)
    return new_session(db, user, response, expires_at)


@password_router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(data: AccountDeletion, user: Annotated[User, Depends(current_user)], db: Annotated[Session, Depends(get_db)]) -> None:
    """Deletes the account for good, with its favourites and preferences. The password confirms it."""
    if not password_hash.verify(data.password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid credentials")
    db.delete(user)
    db.commit()


router.include_router(password_router)