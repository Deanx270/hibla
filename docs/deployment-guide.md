# Free-Tier Deployment Guide (`hibla`)

This guide walks through deploying **hibla** on $0 free-tier infrastructure:
- **Database, Auth & Private Storage:** Supabase Free Tier (already provisioned via [`supabase-setup.md`](supabase-setup.md))
- **FastAPI Backend & XGBoost Inference:** Render Free Tier (`render.yaml`)
- **Mobile-First PWA Frontend:** Cloudflare Pages (`frontend/`)
- **Keep-Alive Automation:** Cloudflare Workers Cron Triggers (`infra/keepalive-worker/`)

---

## Prerequisites

1. Public GitHub repository connected to your Render and Cloudflare accounts.
2. Live Supabase project configured per [`supabase-setup.md`](supabase-setup.md) with schema `0001_initial_schema.sql` applied and private `hair-scans` storage bucket verified.
3. Values from your local `.env` (keep strictly out of Git):
   - `SUPABASE_URL` / `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY` (publishable key)
   - `SUPABASE_SERVICE_ROLE_KEY` (secret server-side key)
   - `HEALTH_PING_TOKEN` (long random string used exclusively by the keep-alive Worker)

---

## Step 1 — Deploy the FastAPI Backend to Render Free Tier

1. Sign in to **Render** (`https://dashboard.render.com`) and choose **New + -> Blueprint** (or **New + -> Web Service**).
2. Connect your GitHub repository (`hibla`). Render detects [`render.yaml`](../render.yaml) automatically:
   - **Region:** Singapore (`singapore`, matching Supabase `ap-southeast-1`)
   - **Build Command:** `pip install -r backend/requirements.txt && python -m ml.scripts.train_waste_models` *(trains `xgboost-physics-v1` cleanly into `ml/artifacts/waste_model.joblib` during build)*
   - **Start Command:** `uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port $PORT`
   - **Health Check Path:** `/health`
3. Enter the 4 `sync: false` secrets when prompted:
   - `SUPABASE_URL`: your Supabase project URL
   - `SUPABASE_SERVICE_ROLE_KEY`: your Supabase `sb_secret_...` key
   - `HEALTH_PING_TOKEN`: your random health-check token
   - `CORS_ORIGINS`: temporarily set `http://localhost:5173` (you will add your Cloudflare Pages URL right after Step 2)
4. Deploy and copy your live Render URL (for example `https://hibla-api.onrender.com`).
5. Verify both endpoints:
   - Browser or curl: `https://<your-render-url>/health` -> `{"status":"ok","environment":"production"}`
   - Authenticated DB check (from PowerShell):
     ```powershell
     Invoke-RestMethod -Uri "https://<your-render-url>/health/db" -Headers @{ "X-Health-Token" = "<your-health-token>" }
     ```

---

## Step 2 — Deploy the Mobile PWA Frontend to Cloudflare Pages

1. Sign in to **Cloudflare Dashboard** (`https://dash.cloudflare.com`) -> **Workers & Pages -> Create -> Pages -> Connect to Git**.
2. Select your `hibla` repository and configure the build settings:
   - **Production branch:** `main`
   - **Root directory:** `frontend`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
3. Under **Environment variables (Production)**, add:
   - `VITE_API_BASE_URL` = `https://<your-render-url>` *(no trailing slash)*
   - `VITE_SUPABASE_URL` = your Supabase URL
   - `VITE_SUPABASE_ANON_KEY` = your Supabase `sb_publishable_...` key
4. Deploy and note your live Cloudflare Pages URL (for example `https://hibla.pages.dev`).
5. **Update CORS & Auth Redirects (Required):**
   - **Render -> `hibla-api` -> Environment:** Update `CORS_ORIGINS` to `https://<your-pages-domain>.pages.dev,http://localhost:5173` and trigger a manual redeploy/save.
   - **Supabase Dashboard -> Authentication -> URL Configuration:**
     - **Site URL:** `https://<your-pages-domain>.pages.dev`
     - **Redirect URLs:** add `https://<your-pages-domain>.pages.dev/**` and `http://localhost:5173/**`

Security headers (`Permissions-Policy: camera=(self)`) and SPA fallback routing (`/* /index.html 200`) are applied automatically via [`frontend/public/_headers`](../frontend/public/_headers) and [`frontend/public/_redirects`](../frontend/public/_redirects).

---

## Step 3 — Deploy Keep-Alive Cron Triggers to Cloudflare Workers

Cloudflare Workers runs two free cron schedules ([`infra/keepalive-worker/wrangler.toml`](../infra/keepalive-worker/wrangler.toml)):
- `*/10 * * * *` -> pings `GET /health` to keep Render Free Tier warm during active hours
- `0 9 * * 1,4` -> pings `GET /health/db` with `X-Health-Token` twice weekly so Supabase PostgreSQL never auto-pauses

```bash
cd infra/keepalive-worker
npm test
npx wrangler login
npx wrangler secret put RENDER_API_URL
npx wrangler secret put HEALTH_PING_TOKEN
npx wrangler deploy
```

Inspect **Workers & Pages -> `hibla-keepalive` -> Triggers -> Cron Events** in the Cloudflare Dashboard to confirm both cron schedules show recent `Ok` runs.

---

## Step 4 — Post-Deployment Smoke Checklist

- Open `https://<your-pages-domain>.pages.dev` on Android Chrome or iOS Safari.
- Install to Home Screen (verify standalone PWA manifest icon and theme color).
- Sign up / sign in with a test participant account, open **Profile & API**, and tap **Check API health** -> confirm `API reachable (ok, production)`.
- Run a sample **4-Angle Scan** photo capture on mobile, confirm camera permission works, verify upload to private `hair-scans` storage, inspect **Styles & 3D**, log a test measurement under **Donation & Growth**, and verify **Waste Log** predicts clipping grams.
