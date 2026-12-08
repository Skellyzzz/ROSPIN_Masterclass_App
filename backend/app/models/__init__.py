"""Every model is imported here, so that importing app.models registers all tables on Base.metadata."""
from app.models.spot import Spot
from app.models.user import User

__all__ = ["Spot", "User"]
