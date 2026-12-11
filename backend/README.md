# hibla Backend (FastAPI)

Lightweight Python FastAPI service handling Supabase JWT authentication, private storage signed URLs, longitudinal length/visit logging, donation plans, and (in later phases) tabular ML inference.

## Local Setup (Python 3.12)

```bash
cd backend
py -3.12 -m venv .venv
.venv\Scripts\activate      # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Create a local `.env` file at the repository root (or `backend/.env` — both are excluded by `.gitignore`) and configure your Supabase credentials before connecting to a live database (see [`../docs/supabase-setup.md`](../docs/supabase-setup.md)).

## Run Locally

```bash
uvicorn app.main:app --reload
```

- Liveness check: `http://localhost:8000/health`
- Interactive Swagger docs: `http://localhost:8000/docs`

## Run Automated Tests

Tests use an in-memory repository override and ephemeral test keys (zero cloud credentials needed):

```bash
pytest -v
```

## Render Production Start Command

```bash
uvicorn app.main:app --host 0.0.0.0 --port $PORT
```
