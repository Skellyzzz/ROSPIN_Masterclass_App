from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Settings from environment variables or backend/.env (copy .env.example). No address is hardcoded:
    the app refuses to start if DATABASE_URL or CORS_ORIGINS is missing."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Dive Spot Finder API"
    database_url: str
    # Sites allowed to call the API from a browser, e.g. ["http://localhost:5173"]
    cors_origins: list[str]


settings = Settings()
