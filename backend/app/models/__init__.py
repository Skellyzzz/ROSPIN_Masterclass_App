"""Every model is imported here, so that importing app.models registers all tables on Base.metadata."""
from app.models.favorite import Favorite
from app.models.preferences import UserPreferences
from app.models.spot import Spot
from app.models.user import User

__all__ = ["Favorite", "Spot", "User", "UserPreferences"]
