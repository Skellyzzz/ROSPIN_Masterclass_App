from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy.orm import Session

from app.api.auth import current_user
from app.db.session import get_db
from app.models import User
from app.schemas.ai_explainer import LayerChatRequest, LayerChatResponse
from app.services import ai_explainer as ai_explainer_service
from app.services.spots import get_spot

router = APIRouter(prefix="/spots", tags=["AI spot explanation"])

Db = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(current_user)]


@router.post("/{spot_id}/explain", response_model=LayerChatResponse)
def explain_spot(
    spot_id: Annotated[int, Path(ge=1)],
    request: LayerChatRequest,
    _user: CurrentUser,
    db: Db,
) -> LayerChatResponse:
    if not ai_explainer_service.assistant_available():
        raise HTTPException(status_code=503, detail=ai_explainer_service.NOT_AVAILABLE)
    spot = get_spot(db, spot_id)
    if spot is None:
        raise HTTPException(status_code=404, detail=f"Spot {spot_id} not found")
    return ai_explainer_service.chat_about_spot(spot, request)
