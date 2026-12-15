# Local Startup Guide

Run **hibla** locally with two terminals — one for the **FastAPI** backend and one for the **Vite + React** PWA frontend. All paths in this guide are relative to your cloned repository folder so anyone on Windows, macOS, or Linux can follow the same steps.

---

## Prerequisites

- **Git**
- **Python 3.12+** (tested on Python 3.12)
- **Node.js 20+ (LTS)** and **npm**

---

## 1. Clone the Repository

```bash
git clone https://github.com/Deanx270/hibla.git
cd hibla
```

---

## 2. Configure `.env` (Required for Live Auth, Database & Storage)

Both the backend (`backend/app/core/config.py`) and Vite frontend (`frontend/vite.config.js` via `envDir: ".."`) read from a single `.env` file in the repository root.

> **Note on Local Preview Mode:** If you only want to explore the UI locally with sample data, the frontend includes a **Local Preview** mode that runs in the browser without Supabase credentials. You will still need `.env` configured before signing in with a real account or uploading photos to private storage.

Create `.env` in the repository root (`.env` is gitignored — never commit real keys; see [`SECURITY.md`](../SECURITY.md)):

```env
# Backend (FastAPI)
ENVIRONMENT=development
CORS_ORIGINS=http://localhost:5173
SUPABASE_URL=https://<your-project-ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<your-supabase-secret-key>
SUPABASE_JWT_SECRET=<your-supabase-jwt-secret>
SUPABASE_STORAGE_BUCKET=hair-scans
HEALTH_PING_TOKEN=<your-random-health-check-token>
WASTE_MODEL_PATH=../ml/artifacts/waste_model.joblib

# Frontend (Vite exposes VITE_* variables to the browser)
VITE_API_BASE_URL=http://localhost:8000
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-supabase-publishable-or-anon-key>
```

For step-by-step instructions on creating those Supabase keys, database tables, and private storage bucket policies, see [`docs/supabase-setup.md`](supabase-setup.md).

---

## 3. One-Time Setup

### A. Backend Virtual Environment & Python Packages

**Windows (PowerShell):**

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
cd ..
```

*(If PowerShell blocks `Activate.ps1` with an execution-policy error, either run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` or invoke the virtual environment's executable directly: `.\.venv\Scripts\pip.exe install -r requirements.txt`.)*

**macOS / Linux (`bash` / `zsh`):**

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cd ..
```

### B. Frontend Dependencies

From the repository root:

```bash
cd frontend
npm install
cd ..
```

### C. Optional: Train the Local Module 1 Waste Model (`.joblib`)

`ml/artifacts/waste_model.joblib` is gitignored so large model binaries stay out of source control. If you skip this step, the backend automatically falls back to its built-in physics estimation model.

From the repository root, run using your backend virtual environment's Python:

**Windows (PowerShell):**

```powershell
.\backend\.venv\Scripts\python.exe -m ml.scripts.train_waste_models
```

**macOS / Linux:**

```bash
./backend/.venv/bin/python -m ml.scripts.train_waste_models
```

---

## 4. Start the App (Two Terminals)

Open **two terminal windows** in the repository root.

### Terminal 1 — Backend API (`http://localhost:8000`)

**Windows (PowerShell):**

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

*(If your `.venv` is already activated on Windows, macOS, or Linux, you can simply run `uvicorn app.main:app --reload --port 8000` inside `backend/`.)*

- Liveness check: `http://localhost:8000/health`
- Interactive Swagger API docs: `http://localhost:8000/docs`

### Terminal 2 — Frontend PWA (`http://localhost:5173`)

```bash
cd frontend
npm run dev
```

Open `http://localhost:5173` in your browser.

To test on a smartphone over the same local Wi-Fi network, expose Vite on your LAN IP instead:

```bash
cd frontend
npm run dev -- --host
```

*(Remember to add your LAN URL, e.g. `http://192.168.1.x:5173`, to `CORS_ORIGINS` in `.env` and set `VITE_API_BASE_URL` if your phone calls the API directly.)*

---

## 5. Tests, Production Build & Worker Commands

| Check / Task | Directory to Run From | Command |
| :--- | :--- | :--- |
| **Backend unit & API tests** | `backend/` *(venv active)* | `pytest -v` |
| **Frontend unit tests** | Repository root | `node --test frontend/tests/*.test.js` |
| **Frontend production build** | `frontend/` | `npm run build` |
| **Preview production build** | `frontend/` | `npm run preview` |
| **Keep-alive worker tests** | `infra/keepalive-worker/` | `npm test` |
| **Deploy keep-alive worker** | `infra/keepalive-worker/` | `npm run deploy` *(requires `wrangler` auth; see [`deployment-guide.md`](deployment-guide.md))* |

---

## 6. Troubleshooting

- **PowerShell blocks `.venv\Scripts\Activate.ps1`:** Run commands directly through `.\.venv\Scripts\python.exe` (for example `.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000` and `.\.venv\Scripts\python.exe -m pytest -v`) or run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.
- **Port `8000` or `5173` already in use:** Pass a different port (`--port 8001` for Uvicorn or `--port 5174` for Vite) and update `CORS_ORIGINS` / `VITE_API_BASE_URL` in `.env` to match.
- **CORS blocked in browser console:** Verify `CORS_ORIGINS` in root `.env` matches the exact origin in your browser address bar (for example `http://localhost:5173` vs `http://127.0.0.1:5173`), then restart Uvicorn.
- **`waste_model.joblib` not found:** FastAPI safely defaults to `physics-fallback-v1`; run the optional Step 3C command above whenever you want the trained RF/XGBoost model active locally.
