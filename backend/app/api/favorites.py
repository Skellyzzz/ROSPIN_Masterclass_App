from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.auth import current_user
from app.db.session import get_db
from app.models import Favorite, Spot, User
from app.schemas.spot import SpotCollection
from app.services import spots as spots_service

router = APIRouter(prefix="/favorites", tags=["favorites"])

CurrentUser = Annotated[User, Depends(current_user)]
Db = Annotated[Session, Depends(get_db)]


@router.get("", response_model=SpotCollection)
def list_favorites(user: CurrentUser, db: Db) -> SpotCollection:
    """The signed-in user's saved spots, most recently saved first, in the same shape as GET /api/spots."""
    query = (
        spots_service.map_query()
        .join(Favorite, Favorite.spot_id == Spot.id)
        .where(Favorite.user_id == user.id)
        .order_by(Favorite.created_at.desc(), Spot.id)
    )
    return spots_service.to_collection(db, query)


@router.put("/{spot_id}", status_code=status.HTTP_204_NO_CONTENT)
def add_favorite(spot_id: int, user: CurrentUser, db: Db) -> Response:
    """Save a spot. Saving one that is already saved changes nothing."""
    if db.scalar(select(Spot.id).where(Spot.id == spot_id)) is None:
        raise HTTPException(404, f"Spot {spot_id} not found")
    if db.get(Favorite, (user.id, spot_id)) is None:
        db.add(Favorite(user_id=user.id, spot_id=spot_id))
        try:
            db.commit()
        except IntegrityError:  # saved at the same moment by another request
            db.rollback()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/{spot_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_favorite(spot_id: int, user: CurrentUser, db: Db) -> Response:
    """Unsave a spot. Removing one that is not saved changes nothing."""
    db.execute(delete(Favorite).where(Favorite.user_id == user.id, Favorite.spot_id == spot_id))
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
