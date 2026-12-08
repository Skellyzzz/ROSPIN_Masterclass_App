# Dive Spot Finder – Frontend

Web client for discovering and exploring cliff jumping spots.

Built with **React**, **TypeScript**, **Vite** and **Tailwind CSS**.

## Architecture and capabilities

React Router provides public landing and authentication pages and protected dashboard, map, spot detail and profile routes. Authentication uses a session-storage bearer token and restores the user through the API. The dashboard and Leaflet map consume spot data from the backend; the detail page embeds the experimental GIS 3D viewer. Favourites and preferences are placeholders.

The stack includes React, React Router, TypeScript, Vite, Tailwind CSS, Leaflet, i18next and Lucide. Vitest and Testing Library cover frontend behavior. Spot ratings and depths are estimates, not safety guarantees: verify conditions, depth, hazards and exit on site.

## Prerequisites and setup

Install Node.js and npm; locked dependencies include the engine range `^20.19.0 || ^22.13.0 || >=23.5.0`. Check `package-lock.json` for the installed dependencies' requirements. The FastAPI backend and database are needed for authentication and spot data; see the [root setup guide](../README.md). The sibling `gis/outputs/webapp` directory is required for the prototype assets.

From `frontend`, copy the example only if `.env` does not already exist:

```powershell
Copy-Item .env.example .env
npm install
npm run dev
```

Open <http://localhost:5173>. `VITE_API_URL` in `frontend/.env` is required; the example uses `http://localhost:8000`, but there is no application fallback. Restart Vite after changing it. Values exposed through `VITE_` are visible to the browser and must not contain secrets. `src/config.ts` reads the configuration.

## Commands

Run these from `frontend`:

| Command | Purpose |
|---|---|
| `npm run dev` | Start Vite's development server. |
| `npm test` | Run Vitest tests. |
| `npm run build` | Type-check and build to `dist/`. |
| `npm run lint` | Run Oxlint. |
| `npm run preview` | Preview a production build locally. |

## Source layout

```text
frontend/
├── src/
│   ├── api/                 # API clients and types
│   ├── auth/                # Authentication context and route guards
│   ├── components/          # Pages, layout, map and UI components
│   ├── i18n/                # Translations
│   ├── services/            # Dashboard data service
│   ├── types/               # Shared types
│   ├── App.tsx              # Routes
│   ├── config.ts            # Environment configuration
│   └── main.tsx             # Entry point
├── tests/
├── package.json
└── vite.config.ts
```

The `@` alias points to `src/`. Vite serves the sibling GIS prototype during development and copies its assets into the production build. Static hosting must serve those assets and handle application routes; actual hosting behavior depends on the provider. The 3D view requires WebGL and external resources. See the [GIS guide](../gis/README.md) for data sources and limitations.