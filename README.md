# Dive Spot Finder

A platform for discovering and exploring cliff jumping spots.

## Project Structure

```
ROSPIN_Masterclass_App/
├── frontend/            # React + TypeScript + Vite + Tailwind CSS
├── backend/             # FastAPI, migrations and data importer
├── gis/                 # Satellite + LiDAR data pipeline, QGIS project, web app prototype
├── docker-compose.yml   # PostgreSQL + PostGIS
└── README.md
```

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Backend | Python, FastAPI |
| Database | PostgreSQL + PostGIS |
| Infrastructure | Docker Compose (database) |

## Current functionality and limitations

- **Implemented:** account registration, login and profile editing; a dashboard with spot counts; and a map with satellite/OSM basemaps and spot filters. The backend exposes spot details and spatial filters.
- **Partial:** spot details embed the separate GIS 3D viewer. Favourites and preferences are placeholders, not functional features.
- **Experimental:** GIS-derived ratings and 3D views cover a fixed Mallorca study area, depend on available assets and external services, and are not a live worldwide dataset.

**Safety:** Spot ratings are pre-selection estimates, not a guarantee of safety. Estimated depths can have errors of approximately 1–3 m; check depth, hazards, exit and current conditions on site before any jump.

## Prerequisites

- Docker Desktop with Compose, Python 3.11+ and Node.js. The locked frontend dependencies specify engine ranges including `^20.19.0 || ^22.13.0 || >=23.5.0`; check `frontend/package-lock.json` for the installed dependency requirements. Runtime compatibility across versions has not been verified.
- The sibling `gis/outputs/webapp` assets are needed by the frontend build and 3D viewer.

## Configuration

Copy each `.env.example` only if its corresponding `.env` does not already exist. Never commit secrets.

| File | Purpose |
|---|---|
| `.env` | Compose database user, password, name and host port. |
| `backend/.env` | `DATABASE_URL`, `CORS_ORIGINS` and a private, stable `JWT_SECRET` of at least 32 characters. |
| `frontend/.env` | Required `VITE_API_URL`; browser-visible, so never put secrets here. |

The AI spot assistant uses local Ollama by default, so no hosted API key is required. Install Ollama, then run `ollama pull qwen3.5:4b`; the backend uses that local model for layer explanations and follow-up chat. To use the optional hosted provider instead, set `AI_PROVIDER=openai` and `OPENAI_API_KEY` in `backend/.env` (optionally `OPENAI_MODEL`, default `gpt-4o-mini`). Keep the key on the backend; OpenAI API usage may incur charges.

Set `DATABASE_URL` to `postgresql+psycopg://<user>:<password>@localhost:<port>/<database>` using the actual database credentials and Compose host port. URL-encode special characters in credentials. Changing `POSTGRES_PASSWORD` in `.env` does not change the password of an already initialized database; update the database password separately if necessary. Do not delete the database volume to troubleshoot: that deletes data.

## Local setup

These commands use PowerShell on Windows. Run each block in the indicated directory; on macOS/Linux use the virtual environment's `.venv/bin` executables instead.

1. From the repository root, create `.env` if needed, configure its database password, and start the database:

```powershell
Copy-Item .env.example .env
docker compose up -d
```

2. From `backend`, create the environment, install dependencies and create `backend/.env` if needed:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(32))"
```

Set `JWT_SECRET` to the generated value and configure `DATABASE_URL` and `CORS_ORIGINS` in `backend/.env`. Use an installed compatible Python version if 3.13 is unavailable. Then apply migrations and start the API:

```powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

To load or refresh the spots, run the following separately from `backend` before or while the API is running. It updates one area from `gis/outputs/webapp/spots.geojson` (or a file given after `--area`) and leaves other areas alone. A spot found again within 10 m (`--match-m`) keeps its id, so links and favourites stay valid; new spots get new ids; spots the new run no longer finds are deleted. Add `--dry-run` first to see the counts without changing anything.

```powershell
.\.venv\Scripts\python.exe -m scripts.import_spots --area east_coast --dry-run
.\.venv\Scripts\python.exe -m scripts.import_spots --area east_coast
```

3. In another terminal, from `frontend`, create `.env` if needed, then install and start:

```powershell
Copy-Item .env.example .env
npm install
npm run dev
```

Open <http://localhost:5173>. The API documentation is at <http://localhost:8000/docs>; <http://localhost:8000/api/health/db> checks the database and PostGIS connection. See [frontend setup](frontend/README.md) for more details.

## API

| Endpoint | Authentication | Purpose |
|---|---|---|
| `GET /api/health`, `GET /api/health/db` | Public | Health and PostGIS checks. |
| `GET /api/spots`, `GET /api/spots/{spot_id}` | Public | GeoJSON spots and details. Each spot has an `area` (e.g. `east_coast`). The list supports `area`, `bbox`, `safety`, `difficulty_max`, `height_min` and `height_max`. |
| `POST /api/spots/{spot_id}/explain` | Bearer token | Contextual chat about one of the six map layers, grounded in the selected spot’s stored data and conversation history. Missing values stay unavailable; the response cannot establish cliff-diving safety. |
| `POST /api/auth/register`, `POST /api/auth/login` | Public | Register or log in and receive a bearer token. |
| `POST /api/auth/google` | Public | Sign in or sign up with Google: takes the assertion from the Google verifier function (below) and returns a bearer token. An account with the same email is linked. |
| `POST /api/auth/verify-email` | Public | Confirm the email with the token from the confirmation link (sent at sign-up). |
| `POST /api/auth/resend-verification` | Bearer token | Send the confirmation link again (at most 3 an hour). |
| `POST /api/auth/forgot-password` | Public | Email a password reset link (same answer whether or not the account exists; at most 3 an hour). |
| `POST /api/auth/reset-password` | Public | Set a new password with the token from the reset link; signs in and ends other sessions. |
| `GET /api/auth/me`, `PATCH /api/auth/me` | Bearer token | Read the account or update its name. |
| `DELETE /api/auth/me` | Bearer token | Delete the account with its favourites and preferences; body `{"password": ...}` confirms it. |
| `POST /api/auth/change-password` | Bearer token | Change the account password. Signs out every other session and returns a new token for this one. |
| `GET /api/favorites`, `PUT /api/favorites/{spot_id}`, `DELETE /api/favorites/{spot_id}` | Bearer token | The account's saved spots (newest first, same shape as `/api/spots`), save a spot, unsave it. |
| `GET /api/preferences`, `PUT /api/preferences` | Bearer token | The account's `level` (`beginner`, `intermediate`, `advanced`), `max_height_m` and `max_walk_m` (from parking); `null` means no limit. `PUT` replaces all three. |

### Email: confirmation and password reset

Emails go through Amazon SES. The API's Lambda reaches SES through a VPC interface endpoint for `email-smtp` (private DNS on), with SMTP credentials from SES in the Lambda's environment: `EMAIL_MODE=smtp`, `EMAIL_FROM`, `FRONTEND_URL`, `SMTP_HOST=email-smtp.eu-north-1.amazonaws.com`, `SMTP_USERNAME`, `SMTP_PASSWORD`. While SES is in its sandbox it delivers only to addresses verified in the SES console. Locally, `EMAIL_MODE=console` prints the emails (with their links) in the API's window.

Accounts made before this, and Google accounts, count as confirmed. Unconfirmed users can still log in and see a banner; `REQUIRE_EMAIL_VERIFICATION=true` blocks login until they confirm. Reset links work once, for 30 minutes; confirmation links for 24 hours.

### Google sign-in

The API's Lambda runs inside the VPC with no internet, so it cannot fetch Google's signing keys to check a Google ID token. A second, small Lambda outside the VPC (`backend/google_verify/`, no database access) checks the token and answers with a 2-minute assertion signed with `GOOGLE_ASSERTION_SECRET`, which only the API accepts. Flow: Google button -> ID token -> verifier -> assertion -> `POST /api/auth/google` -> login token.

Locally: set `GOOGLE_CLIENT_ID` and `GOOGLE_ASSERTION_SECRET` in `backend/.env`, `VITE_GOOGLE_CLIENT_ID` and `VITE_GOOGLE_VERIFY_URL=http://localhost:8001` in `frontend/.env`, and run the verifier from `backend` with `.\.venv\Scripts\python.exe -m google_verify.local`. Without these settings the Google button is hidden and the endpoint answers 503.

Login tokens last 8 hours (`JWT_ACCESS_TOKEN_MINUTES`). After 5 wrong passwords for one email, or 20 from one address, within 15 minutes, login answers `429 Too Many Requests` until the oldest failure is 15 minutes old.

JWTs expire after 30 minutes by default. The browser stores the token for the session; changing the secret invalidates issued tokens. Password changes do not revoke existing tokens.

## Tests and builds

From `backend`, install test dependencies with `.\.venv\Scripts\python.exe -m pip install -r requirements-test.txt`, then run `.\.venv\Scripts\python.exe -m pytest`. The auth and preferences tests use SQLite. The favourites tests need PostGIS: set `TEST_DATABASE_URL` to a separate database (setup steps at the top of `tests/test_favorites.py`), otherwise they are skipped. The importer is not tested. From `frontend`, run `npm test` (Vitest), `npm run lint` (Oxlint), and `npm run build`; `npm run preview` previews the build.

## GIS pipeline and deployment

The experimental pipeline derives depth estimates from PlanetScope and ICESat-2, analyzes LiDAR cliffs, orthophotos, waves and access, and exports spot data and a static 3D prototype. The existing Mallorca output reports 133 spots. Full regeneration requires prepared datasets, licensed Planet imagery, QGIS with PDAL, a separate Python environment and external services; some inputs are not included. Scripts can overwrite generated outputs. See [GIS methodology, attribution and setup](gis/README.md) and [output details and safety limitations](gis/outputs/README.md).

Docker Compose provisions the database only. The backend includes `scripts/build_lambda.py` for Lambda packaging, but production deployment is not verified. The frontend build copies GIS prototype assets; static hosting must serve them and support application routes.

## Troubleshooting

- Missing `JWT_SECRET`: configure it in `backend/.env` before migrations or API startup.
- Database unavailable or password rejected: check Docker, the port and the credentials of the existing database against `DATABASE_URL`.
- No spots: check `/api/spots`, then import the area with `scripts.import_spots --area ...` (try `--dry-run` first).
- Missing `VITE_API_URL`: configure `frontend/.env` and restart Vite.

## Roadmap

- Validate spot data and 3D rendering against real-world observations and additional devices.
- Improve spot discovery and extend coverage where reliable data is available.
- Complete favourites and preferences.
