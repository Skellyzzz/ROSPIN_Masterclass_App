from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field, SecretStr, field_validator


class Settings(BaseSettings):
    """Settings from environment variables or backend/.env (copy .env.example). No address is hardcoded:
    the app refuses to start if DATABASE_URL or CORS_ORIGINS is missing."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Dive Spot Finder API"
    database_url: str
    # Sites allowed to call the API from a browser, e.g. ["http://localhost:5173"]
    cors_origins: list[str]
    jwt_secret: SecretStr = Field(min_length=32)
    # How long a login lasts. Tokens can be revoked (password change), so a working day is fine.
    jwt_access_token_minutes: int = Field(default=480, gt=0)
    # Shared with the Google verifier function (google_verify/); unset means Google sign-in is off.
    google_assertion_secret: SecretStr | None = Field(default=None, min_length=32)

    @field_validator("google_assertion_secret", mode="before")
    @classmethod
    def empty_means_off(cls, value):
        return value or None  # GOOGLE_ASSERTION_SECRET= (as in .env.example) turns Google sign-in off


settings = Settings()
