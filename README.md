# Dive Spot Finder

A platform for discovering cliff jumping spots, monitoring marine water quality and detecting potential oil spills using satellite data.

## Project Structure

```
ROSPIN_Masterclass_App/
├── frontend/            # React + TypeScript + Vite + Tailwind CSS
├── backend/             # FastAPI (to be added)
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

## Prerequisites

- [Node.js](https://nodejs.org/) 20.19+ or 22+
- [Python](https://www.python.org/) 3.11+
- [Docker Desktop](https://www.docker.com/products/docker-desktop/)
- Git

## Quick Start

Settings live in `.env` files that are never committed. Each folder that needs one has a committed
`.env.example` listing the keys: copy it to `.env` and fill in your values.

| File | Used by | Holds |
|---|---|---|
| `.env` | `docker-compose.yml` | database user, password, name, port |
| `backend/.env` | the API | database connection string, allowed frontend addresses, JWT secret |
| `frontend/.env` | the web app | the API's address (public: never put secrets here) |

### 1. Database

```bash
cp .env.example .env        # then set your own POSTGRES_PASSWORD
docker compose up -d
```

### 2. Frontend

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

The app runs at <http://localhost:5173>. See [`frontend/README.md`](frontend/README.md) for details.

### 3. Backend

```bash
cd backend
py -3.13 -m venv .venv                 # Python 3.11+
.venv/Scripts/python -m pip install -r requirements.txt
cp .env.example .env
# Set JWT_SECRET in .env to a unique random value generated with:
# .venv/Scripts/python -c "import secrets; print(secrets.token_urlsafe(32))"
.venv/Scripts/alembic upgrade head     # create or update the tables
.venv/Scripts/python -m scripts.import_spots   # load the 133 spots from gis/outputs/webapp/spots.geojson
.venv/Scripts/uvicorn app.main:app --reload
```

The API runs at <http://localhost:8000> (interactive docs at `/docs`). On macOS/Linux use `.venv/bin/` instead of `.venv/Scripts/`.

Authentication endpoints are `POST /api/auth/register`, `POST /api/auth/login` and the protected `GET /api/auth/me` (Bearer token). Tokens expire after 30 minutes by default. Keep `JWT_SECRET` private and stable; changing it invalidates issued tokens. Install test dependencies with `pip install -r requirements-test.txt` and run `python -m pytest tests/test_auth.py` from `backend`.

**Changing the database:** edit or add a model in `backend/app/models/`, then generate a migration and read it before applying it:

```bash
.venv/Scripts/alembic revision --autogenerate -m "describe the change"
.venv/Scripts/alembic upgrade head
```

The import script replaces all spots each time it runs. Spot texts are stored as codes (e.g. `seabed: "sand"`, issue `rocks_at_entry`) for the frontend to translate. The GIS pipeline writes them (`issue_codes`, `seabed_code`, … in `spots.geojson`); the import stops if it meets a code missing from the lists in `backend/scripts/import_spots.py`.

**Deploying the API to AWS Lambda:** build the package, then upload `backend/build/lambda.zip` to the Lambda
function (runtime Python 3.13, architecture arm64, handler `app.lambda_handler.handler`). The function reads
`DATABASE_URL`, `CORS_ORIGINS` and `JWT_SECRET` from its environment variables, set in the Lambda console, never in the zip.

```bash
.venv/Scripts/python scripts/build_lambda.py   # add --arch x86_64 for an x86_64 function
```

## Database (PostgreSQL + PostGIS)

The database runs in Docker using the `postgis/postgis:16-3.4` image.

### Connection details

The user, password, database name and port come from the root `.env` (see `.env.example`). The backend
connects with the matching `DATABASE_URL` in `backend/.env`:

```
postgresql+psycopg://<POSTGRES_USER>:<POSTGRES_PASSWORD>@localhost:<DB_PORT>/<POSTGRES_DB>
```

The example port, `5433`, avoids conflicts with a local PostgreSQL instance on `5432`. The database keeps
the password it was first created with: changing `POSTGRES_PASSWORD` later has no effect until you
recreate the volume (`docker compose down -v`, which deletes the data).

### Verify PostGIS

Replace `divespot` with your `POSTGRES_USER` / `POSTGRES_DB` if you changed them.

```bash
docker exec -it divespot-db psql -U divespot -d divespot -c "SELECT PostGIS_Version();"
```

Run a basic spatial query:

```bash
docker exec -it divespot-db psql -U divespot -d divespot -c "SELECT ST_AsText(ST_SetSRID(ST_MakePoint(28.0, 44.2), 4326));"
```

Expected result: `POINT(28 44.2)`.

### Useful commands

| Command | Effect |
|---|---|
| `docker compose up -d` | Start the database |
| `docker compose stop` | Stop it (data is kept) |
| `docker compose down` | Remove the container (data is kept in the volume) |
| `docker compose down -v` | Remove the container and all data |
| `docker ps` | Check running containers |

### Troubleshooting

- **`port is already allocated`:** another service is using the port. Set another `DB_PORT` in `.env` (for example `5434`) and use the same port in `backend/.env`'s `DATABASE_URL`.
- **`required variable ... is missing a value`:** the root `.env` is missing or incomplete; copy `.env.example` to `.env`.
- **Docker command not found or engine not running:** start Docker Desktop and wait until it reports the engine is running.

## GIS data pipeline (`gis/`)

The satellite and LiDAR processing behind the spots: PlanetScope water depth calibrated with ICESat-2, Sentinel-2 monthly statistics, LiDAR cliff analysis, orthophoto rock detection, wave exposure and swim routes. For the Mallorca test area it already produces 133 rated jump spots (`gis/outputs/spots/cliff_spots.gpkg`) and a static web app prototype with a 3D diorama per spot (`gis/outputs/webapp`).

Details, data sources and how to run it: [`gis/README.md`](gis/README.md).

## Roadmap

- **Phase 1 – MVP Foundation:** authentication, dashboard, interactive map, first cliff jumping spots, water quality structure
- **Phase 2 – Advanced Features:** Copernicus Marine data, bathymetry, suitability score, oil spill detection with Sentinel-1
- **Phase 3 – Finalization:** environmental alerts, anomaly detection, testing, documentation, demo