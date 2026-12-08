from typing import Annotated

import jwt
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import DUMMY_HASH, create_access_token, password_hash
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import AuthResponse, Credentials, PasswordChange, ProfileUpdate, Registration, UserResponse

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
            algorithms=["HS256"], options={"require": ["sub", "exp", "iat"]},
        )
        subject = payload["sub"]
        if not isinstance(subject, str) or not subject.isascii() or not subject.isdecimal() or len(subject) > 10:
            raise ValueError("Invalid subject")
        user = db.get(User, int(subject))
    except (jwt.InvalidTokenError, ValueError, OverflowError):
        raise unauthorized()
    if user is None:
        raise unauthorized()
    return user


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
    return AuthResponse(user=UserResponse.model_validate(user), token=create_access_token(user.id))


@router.post("/login", response_model=AuthResponse)
def login(data: Credentials, db: Annotated[Session, Depends(get_db)]) -> AuthResponse:
    user = db.scalar(select(User).where(User.email == data.email))
    valid = password_hash.verify(data.password, user.password_hash if user else DUMMY_HASH)
    if user is None or not valid:
        raise unauthorized("Invalid email or password")
    return AuthResponse(user=UserResponse.model_validate(user), token=create_access_token(user.id))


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


@password_router.post("/change-password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(data: PasswordChange, user: Annotated[User, Depends(current_user)], db: Annotated[Session, Depends(get_db)]) -> None:
    if not password_hash.verify(data.current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid credentials")
    user.password_hash = password_hash.hash(data.new_password)
    db.commit()


router.include_router(password_router)