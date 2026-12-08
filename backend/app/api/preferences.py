from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.auth import current_user
from app.db.session import get_db
from app.models import User, UserPreferences
from app.schemas.preferences import Preferences

router = APIRouter(prefix="/preferences", tags=["preferences"])

CurrentUser = Annotated[User, Depends(current_user)]
Db = Annotated[Session, Depends(get_db)]


@router.get("", response_model=Preferences)
def get_preferences(user: CurrentUser, db: Db) -> Preferences:
    """The signed-in user's preferences; all null until they save some."""
    saved = db.get(UserPreferences, user.id)
    return Preferences.model_validate(saved) if saved else Preferences()


@router.put("", response_model=Preferences)
def save_preferences(data: Preferences, user: CurrentUser, db: Db) -> Preferences:
    """Replace the signed-in user's preferences with these; a missing or null field clears that limit."""
    saved = db.get(UserPreferences, user.id)
    if saved is None:
        saved = UserPreferences(user_id=user.id)
        db.add(saved)
    for field, value in data.model_dump().items():
        setattr(saved, field, value)
    try:
        db.commit()
    except IntegrityError:  # first save sent twice at the same moment: the other request created the row
        db.rollback()
        saved = db.get(UserPreferences, user.id)
        for field, value in data.model_dump().items():
            setattr(saved, field, value)
        db.commit()
    return Preferences.model_validate(saved)
