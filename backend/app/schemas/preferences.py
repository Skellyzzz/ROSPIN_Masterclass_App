from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Level = Literal["beginner", "intermediate", "advanced"]


class Preferences(BaseModel):
    """GET and PUT /api/preferences. null means "no limit" (or, for level, "not chosen")."""

    model_config = ConfigDict(from_attributes=True)

    level: Level | None = None
    max_height_m: float | None = Field(default=None, gt=0, le=100, description="Highest jump wanted, metres")
    max_walk_m: float | None = Field(default=None, ge=0, le=100_000, description="Longest walk from parking, metres")
