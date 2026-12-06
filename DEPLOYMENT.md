# Wort-Duell online setup and deployment

The original game remains usable by opening [index.html](./index.html) directly. Online rooms need a running FastAPI service and a hosted static frontend so browser WebSockets and cross-origin API requests can reach the backend.

## Local development

1. Create a local environment and install dependencies:

   ```sh
   python3 -m venv .venv
   .venv/bin/pip install -r requirements.txt
   ```

2. Copy `.env.example` to `.env`. Keep the local SQLite URL and replace `JWT_SECRET` with a unique random value of at least 32 characters.
3. From the project root, initialize the local database and seed the catalog:

   ```sh
   PYTHONPATH=backend .venv/bin/python -m app.init_db
   PYTHONPATH=backend .venv/bin/python -m app.seed
   ```

4. Set `FRONTEND_URL=http://127.0.0.1:5173` in `.env`, set `apiBaseUrl` in [config.js](./config.js) to `http://127.0.0.1:8000`, and start the API and static server in separate terminals:

   ```sh
   .venv/bin/uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
   python3 -m http.server 5173
   ```

5. Open `http://127.0.0.1:5173/online.html`. The offline game can still be opened from `index.html`.

## Supabase PostgreSQL

1. Create a Supabase project and obtain its PostgreSQL connection URL. Prefer the pooler URL for application traffic; ensure the URL includes SSL settings required by the project.
2. Apply [backend/migrations/001_initial_schema.sql](./backend/migrations/001_initial_schema.sql) once using the Supabase SQL editor or `psql`.
3. Seed the catalog from the repository root using the same `DATABASE_URL`:

   ```sh
   PYTHONPATH=backend .venv/bin/python -m app.seed
   ```

The seed operation merges by vocabulary entry ID and is safe to rerun. Export updated entries from `words.js` with `node scripts/export-vocabulary.cjs` before reseeding.

## Render API

Create a Render Web Service using the repository root:

- Build command: `pip install -r requirements.txt`
- Start command: `uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port $PORT --proxy-headers`
- Health check path: `/healthz`

Set these Render environment variables; never commit production values:

- `APP_ENV=production`
- `DATABASE_URL` — Supabase PostgreSQL connection URL
- `JWT_SECRET` — unique random secret, at least 32 characters
- `FRONTEND_URL` — exact Cloudflare Pages origin; multiple explicit origins may be comma-separated
- `ROOM_TTL_HOURS=24`
- `SESSION_TTL_HOURS=12`

Run the schema migration and vocabulary seed before sending users to the service. Production startup intentionally does not create tables automatically.

## Cloudflare Pages static frontend

Deploy the repository root as a static Pages project with no build command. Set the public API origin in [config.js](./config.js), for example:

```js
window.WORT_DUELL_CONFIG = {
  apiBaseUrl: "https://your-wort-duell-api.onrender.com"
};
```

This value is public browser configuration, not a secret. Add the exact Pages origin to the Render `FRONTEND_URL` allowlist. The backend derives the invite URL from the first configured frontend origin.

## Operational limits

- The initial WebSocket room registry and API rate limiter are in-process. Keep the Render service at one instance until a shared pub/sub and rate-limit store are added.
- Player access tokens are stored in browser local storage so a refresh can restore the room. They are short-lived and revocable; do not serve the site over plain HTTP outside local development.
- Do not add database credentials or `JWT_SECRET` to `config.js`, client-side code, or Pages assets.
- `GET /healthz` is a liveness check; it does not verify the database or vocabulary seed. Confirm a seeded catalog before opening rooms.

## Tests

Run the focused API suite from the backend directory:

```sh
cd backend
../.venv/bin/python -m pytest -q
```
