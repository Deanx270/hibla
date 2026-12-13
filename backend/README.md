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

The default run generates 800 synthetic records. It compares direct and physics-residual Ridge, Random Forest, and XGBoost models on the same five stratified folds of 480 records. The trained candidate with the lowest out-of-fold MAE is refit on those 480 records. The constant and physics-only estimates are reference baselines.

A separate 160 records calibrate the 90% split conformal interval using absolute error divided by predicted grams. The final 160 records measure empirical coverage and mean width, overall and by sex. The coverage target applies to the pooled population under exchangeability. Results on synthetic records do not establish coverage for real visits or personalized estimates. Supply `--real-csv data/raw/real_visits.csv` for a separate evaluation of weighed visits.

Training writes tracked metrics to `ml/artifacts/waste_model_metrics.json`. The local `ml/artifacts/waste_model.joblib` contains the fitted pipeline, prediction mode and conformal quantile. Git ignores this binary, so regenerate it or deploy it alongside the backend. Without it, FastAPI uses the physics estimate. Missing and legacy uncalibrated models retain the previous 15% heuristic range.

## Render Production Start Command

```bash
uvicorn app.main:app --host 0.0.0.0 --port $PORT
```
