# Supabase Setup Guide (`hibla`)

Follow these five steps to provision the free-tier PostgreSQL database, Auth, and private Storage bucket for **hibla**.

---

## Step 1 — Create a Free Supabase Project
1. Sign in at [supabase.com](https://supabase.com) and create a new project named `hibla` (or similar).
2. Choose **Southeast Asia (Singapore / `ap-southeast-1`)** for minimal latency in the Philippines.
3. Save your database password in a password manager (you do **not** need to commit it anywhere).

---

## Step 2 — Run the Initial SQL Migration
1. Open **SQL Editor** in the Supabase Dashboard sidebar.
2. Copy the full contents of [`backend/supabase/migrations/0001_initial_schema.sql`](../backend/supabase/migrations/0001_initial_schema.sql).
3. Paste into a new query and click **Run**.
4. Verify in **Table Editor** that all six tables appear under `public`:
   - `profiles`
   - `hair_scans`
   - `length_measurements`
   - `donation_plans`
   - `visits`
   - `ml_evaluations`

---

## Step 3 — Verify the Private Storage Bucket (`hair-scans`)
1. Open **Storage** in the Supabase Dashboard sidebar.
2. Confirm the bucket **`hair-scans`** exists and **Public** is **OFF** (private).
   - Every uploaded photo and `.glb` mesh is stored under `{user_id}/{scan_id}/...` and accessed strictly via short-lived signed URLs.

---

## Step 4 — Configure Local `.env` (Never Commit)
1. Copy `.env.example` to `.env` at the repository root (or inside `backend/.env` — both are excluded by `.gitignore`):
   ```bash
   cp .env.example .env
   ```
2. In **Project Settings → API** in Supabase, copy:
   - **Project URL** → `SUPABASE_URL` (and `VITE_SUPABASE_URL` for the frontend)
   - **anon / public key** → `VITE_SUPABASE_ANON_KEY`
   - **service_role key** → `SUPABASE_SERVICE_ROLE_KEY` *(keep strictly server-side; never expose to the browser)*
3. **JWT verification note:**
   - Modern Supabase projects sign tokens with **asymmetric keys (JWKS)**, which FastAPI verifies automatically via `SUPABASE_URL` (`/.well-known/jwks.json`).
   - Only if your project uses legacy symmetric **HS256** tokens do you also need to copy the legacy JWT Secret into `SUPABASE_JWT_SECRET`.
4. Generate a random string for `HEALTH_PING_TOKEN` (e.g., `python -c "import secrets; print(secrets.token_urlsafe(32))"`).

---

## Step 5 — Start FastAPI Locally & Verify
1. Activate the backend Python 3.12 virtual environment and start Uvicorn from `backend/`:
   ```bash
   uvicorn app.main:app --reload
   ```
2. Open `http://localhost:8000/health` (returns `{"status": "ok"}`) and `http://localhost:8000/docs` for interactive Swagger API docs.
3. Optional DB ping check:
   ```bash
   curl -H "X-Health-Token: <YOUR_HEALTH_PING_TOKEN>" http://localhost:8000/health/db
   ```
