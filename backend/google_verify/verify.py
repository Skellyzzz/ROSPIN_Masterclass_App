"""Check a Google ID token and turn it into an assertion for the API. See __init__.py for why."""
import json
import os
import time

import jwt
from jwt import PyJWKClient

GOOGLE_KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs"
GOOGLE_ISSUERS = ["accounts.google.com", "https://accounts.google.com"]
# Shared with the API (app/api/google.py): the assertion is only valid there, and only for a moment.
ASSERTION_AUDIENCE = "divespot-api:google-sign-in"
ASSERTION_SECONDS = 120

# Google's keys, downloaded once and kept while this Lambda instance lives (re-fetched for a new key id).
_google_keys = PyJWKClient(GOOGLE_KEYS_URL, cache_keys=True, lifespan=3600)


class InvalidGoogleToken(ValueError):
    pass


def setting(name: str) -> str:
    value = os.environ.get(name, "")
    if not value:
        raise RuntimeError(f"{name} is not set")
    return value


def assertion_for(credential: str, now: float | None = None) -> str:
    """The API's assertion for a valid Google ID token; InvalidGoogleToken otherwise."""
    if not isinstance(credential, str) or not credential:
        raise InvalidGoogleToken("missing credential")
    try:
        key = _google_keys.get_signing_key_from_jwt(credential).key
        claims = jwt.decode(
            credential, key, algorithms=["RS256"],
            audience=setting("GOOGLE_CLIENT_ID"), issuer=GOOGLE_ISSUERS,
            options={"require": ["sub", "email", "exp", "iat", "aud", "iss"]},
        )
    except jwt.PyJWKClientConnectionError:
        raise  # Google unreachable: not the user's fault, the handler answers 502
    except jwt.PyJWTError as e:
        raise InvalidGoogleToken(str(e)) from e
    if claims.get("email_verified") is not True:
        raise InvalidGoogleToken("Google has not verified this email")

    now = int(now if now is not None else time.time())
    return jwt.encode(
        {
            "sub": claims["sub"],  # Google's id for the person: stays the same if they change their email
            "email": claims["email"].lower(),
            "given_name": claims.get("given_name") or "",
            "family_name": claims.get("family_name") or "",
            "aud": ASSERTION_AUDIENCE,
            "iat": now,
            "exp": now + ASSERTION_SECONDS,
        },
        setting("GOOGLE_ASSERTION_SECRET"),
        algorithm="HS256",
    )


def respond(status: int, body: dict) -> dict:
    return {"statusCode": status, "headers": {"Content-Type": "application/json"}, "body": json.dumps(body)}


def handler(event: dict, context: object = None) -> dict:
    """Lambda Function URL entry point: POST {"credential": "<Google ID token>"} -> {"assertion": "..."}.
    CORS is set on the Function URL (allowed origins), not here."""
    if event.get("requestContext", {}).get("http", {}).get("method") != "POST":
        return respond(405, {"detail": "Use POST"})
    body = event.get("body") or ""
    if event.get("isBase64Encoded"):
        import base64
        body = base64.b64decode(body).decode("utf-8", "replace")
    try:
        credential = json.loads(body).get("credential")
        return respond(200, {"assertion": assertion_for(credential)})
    except (InvalidGoogleToken, json.JSONDecodeError, AttributeError):
        return respond(401, {"detail": "Invalid Google sign-in"})
    except jwt.PyJWKClientConnectionError:
        return respond(502, {"detail": "Could not reach Google, try again"})
