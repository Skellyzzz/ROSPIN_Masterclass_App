from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field, SecretStr, field_validator, model_validator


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

    # AI spot assistant: off ("none") unless a provider is chosen. Local Ollama is free to use; OpenAI is an
    # optional hosted provider. Without a provider and model the endpoint answers "AI assistant not available".
    ai_provider: Literal["none", "ollama", "openai"] = "none"
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "qwen3.5:4b"
    openai_api_key: SecretStr = SecretStr("")
    openai_model: str = "gpt-4o-mini"

    @field_validator("google_assertion_secret", mode="before")
    @classmethod
    def empty_means_off(cls, value):
        return value or None  # GOOGLE_ASSERTION_SECRET= (as in .env.example) turns Google sign-in off

    # Email (confirmation and password reset links). "console" prints emails instead of sending them.
    email_mode: Literal["console", "smtp"] = "console"
    email_from: str = "Dive Spot Finder <no-reply@localhost>"
    # Where the links in emails point to, e.g. https://divespot-web.amplify.app (no trailing slash).
    frontend_url: str = "http://localhost:5173"
    smtp_host: str = ""  # e.g. email-smtp.eu-north-1.amazonaws.com
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: SecretStr = SecretStr("")
    # True: login is refused until the email is confirmed. Off by default: while SES is in its sandbox,
    # most addresses would never get the confirmation email.
    require_email_verification: bool = False

    @model_validator(mode="after")
    def smtp_complete(self):
        if self.email_mode == "smtp" and not (self.smtp_host and self.smtp_username and self.smtp_password.get_secret_value()):
            raise ValueError("EMAIL_MODE=smtp needs SMTP_HOST, SMTP_USERNAME and SMTP_PASSWORD")
        self.frontend_url = self.frontend_url.rstrip("/")
        self.ollama_base_url = self.ollama_base_url.rstrip("/")
        return self


settings = Settings()
