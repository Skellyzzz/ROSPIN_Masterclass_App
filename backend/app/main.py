from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse

from app.api import account_email, ai_explainer, auth, favorites, google, health, preferences, spots
from app.core.config import settings

app = FastAPI(title=settings.app_name)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router, prefix="/api")
app.include_router(spots.router, prefix="/api")
app.include_router(ai_explainer.router, prefix="/api")
app.include_router(auth.router, prefix="/api")
app.include_router(google.router, prefix="/api")
app.include_router(account_email.router, prefix="/api")
app.include_router(favorites.router, prefix="/api")
app.include_router(preferences.router, prefix="/api")


@app.get("/", include_in_schema=False)
def root():
    return RedirectResponse(url="/docs")
