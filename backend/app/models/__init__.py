"""Every model is imported here, so that importing app.models registers all tables on Base.metadata."""
from app.models.favorite import Favorite
from app.models.login_failure import LoginFailure
from app.models.preferences import UserPreferences
from app.models.spot import Spot
from app.models.user import User

__all__ = ["Favorite", "LoginFailure", "Spot", "User", "UserPreferences"]
