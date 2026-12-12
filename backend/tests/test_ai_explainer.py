"""The AI spot assistant answers 503 "AI assistant not available" when no model is configured (no crash, no spot lookup)."""
import os

os.environ.setdefault("DATABASE_URL", "sqlite://")
os.environ.setdefault("CORS_ORIGINS", '["http://localhost:5173"]')
os.environ.setdefault("JWT_SECRET", "test-secret-not-for-production-1234567890")

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.api.auth import current_user
from app.core.config import settings
from app.db.session import get_db
from app.main import app
from app.models import User

BODY = {"language": "en", "layer_id": "estimated_depth", "message": "What does the depth layer show?", "history": []}


@pytest.fixture
def client():
    class NoDb:  # any query would fail: the spot is never looked up when the assistant is off
        def __getattr__(self, name):
            raise AssertionError(f"database used: {name}")

    def no_db():
        yield NoDb()

    app.dependency_overrides[current_user] = lambda: User(id=1, first_name="T", last_name="U", email="t@example.com")
    app.dependency_overrides[get_db] = no_db
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.mark.parametrize("provider, ollama_model, openai_key", [
    ("none", "qwen3.5:4b", ""),     # the default: off
    ("ollama", "", ""),             # Ollama without a model
    ("openai", "", ""),             # OpenAI without a key
])
def test_not_available_without_a_model(client, monkeypatch, provider, ollama_model, openai_key):
    monkeypatch.setattr(settings, "ai_provider", provider)
    monkeypatch.setattr(settings, "ollama_model", ollama_model)
    monkeypatch.setattr(settings, "openai_api_key", SecretStr(openai_key))
    response = client.post("/api/spots/1/explain", json=BODY)
    assert response.status_code == 503
    assert response.json() == {"detail": "AI assistant not available"}


def test_default_provider_is_off():
    assert type(settings).model_fields["ai_provider"].default == "none"
