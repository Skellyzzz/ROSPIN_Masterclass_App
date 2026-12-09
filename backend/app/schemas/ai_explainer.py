from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.spot import Issue


class ExplainRequest(BaseModel):
    language: Literal["en", "ro"] = "en"


LayerId = Literal[
    "estimated_depth",
    "turbidity",
    "foam_frequency",
    "seabed_type",
    "wave_exposure",
    "sentinel2",
]


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=1200)


class LayerChatRequest(BaseModel):
    language: Literal["en", "ro"] = "en"
    layer_id: LayerId
    message: str = Field(min_length=1, max_length=1200)
    history: list[ChatMessage] = Field(default_factory=list, max_length=12)


class LayerChatResponse(BaseModel):
    reply: str = Field(min_length=1)
    layer_id: LayerId


class ExplainData(BaseModel):
    depth_est_m: float | None
    depth_uncertainty_m: float | None
    turbidity_fnu: float | None
    monthly_satellite_turbidity_fnu: float | None
    satellite_month: int
    seabed: str | None
    exposure_level: str | None
    summer_calm_days_pct: float | None
    max_wave_at_spot_m: float | None
    forecast_fetched_at: datetime | None
    issues: list[Issue]


class ExplainSource(BaseModel):
    id: str
    label: str
    url: str | None = None


class ExplainResponse(BaseModel):
    explanation: str = Field(min_length=1)
    data: ExplainData
    sources: list[ExplainSource]
    limitations: list[str]
