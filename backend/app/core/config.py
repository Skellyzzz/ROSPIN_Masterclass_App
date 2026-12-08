from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import Literal
from pydantic import Field, SecretStr, model_validator


class Settings(BaseSettings):
    """Settings from environment variables or backend/.env (copy .env.example). No address is hardcoded:
    the app refuses to start if DATABASE_URL or CORS_ORIGINS is missing."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Dive Spot Finder API"
    database_url: str
    # Sites allowed to call the API from a browser, e.g. ["http://localhost:5173"]
    cors_origins: list[str]
    jwt_secret: SecretStr = Field(min_length=32)
    jwt_access_token_minutes: int = Field(default=15, gt=0, le=60)
    refresh_cookie_secure: bool = True
    refresh_cookie_samesite: Literal["strict", "lax", "none"] = "lax"

    @model_validator(mode="after")
    def validate_cookie(self):
        if self.refresh_cookie_samesite == "none" and not self.refresh_cookie_secure:
            raise ValueError("SameSite=None requires a secure cookie")
        return self


settings = Settings()
