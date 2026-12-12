# hibla Keep-Alive Worker (Cloudflare Workers)

Lightweight cron worker on Cloudflare Workers Free Tier (`100,000 req/day`, commercial use allowed) that prevents cold sleeps on Render Free Tier (`*/10 * * * *` -> `GET /health`) and keeps Supabase Free Tier PostgreSQL active (`0 9 * * 1,4` -> `GET /health/db`).

## Run Unit Tests Locally

```bash
cd infra/keepalive-worker
npm test
```

## Deploy to Cloudflare Workers

```bash
cd infra/keepalive-worker
npx wrangler login
npx wrangler secret put RENDER_API_URL
npx wrangler secret put HEALTH_PING_TOKEN
npx wrangler deploy
```

- `RENDER_API_URL`: Your deployed Render FastAPI URL (no trailing slash, e.g. `https://hibla-api.onrender.com`).
- `HEALTH_PING_TOKEN`: Same shared random token configured as `HEALTH_PING_TOKEN` on Render.
