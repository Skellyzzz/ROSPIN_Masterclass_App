"""Every model is imported here, so that importing app.models registers all tables on Base.metadata."""
from app.models.spot import Spot

__all__ = ["Spot"]
