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

## Train Module 1 Waste Model (Optional Offline / Before Local Inference)

From the repository root, run:

```bash
backend\.venv\Scripts\python.exe -m ml.scripts.train_waste_models
```

This generates the physics-grounded synthetic dataset (`data/raw/synthetic_waste_dataset.csv`), benchmarks Ridge, Random Forest, and XGBoost, exports `ml/artifacts/waste_model.joblib`, and writes `ml/artifacts/waste_model_metrics.json`. If `waste_model.joblib` is absent, FastAPI automatically uses the built-in biophysical fallback estimator.

## Render Production Start Command

```bash
uvicorn app.main:app --host 0.0.0.0 --port $PORT
```
