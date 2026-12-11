"""Train and benchmark Module 1 hair clipping waste regression models.

Compares:
1. Literature constant baseline (25.0 g/cut)
2. Ridge Regression
3. Random Forest Regressor
4. XGBoost Regressor

Evaluates with 5-fold Stratified Cross-Validation (overall, male, and female splits),
exports the best model to `ml/artifacts/waste_model.joblib`, and writes tracked metrics
metadata to `ml/artifacts/waste_model_metrics.json`.
"""

from __future__ import annotations

import argparse
import csv
import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.model_selection import StratifiedKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from xgboost import XGBRegressor

from ml.scripts.generate_synthetic_waste_data import (
    generate_synthetic_waste_records,
    write_synthetic_csv,
)

CATEGORICAL_FEATURES = [
    "sex",
    "hair_density_level",
    "hair_texture",
    "cut_type",
    "wet_or_dry",
]
NUMERIC_FEATURES = [
    "pre_cut_length_cm",
    "length_removed_cm",
]
FEATURE_COLUMNS = CATEGORICAL_FEATURES + NUMERIC_FEATURES
LITERATURE_CONSTANT_G = 25.0


def load_records_from_csv(csv_path: Path) -> list[dict[str, Any]]:
    """Load waste records from a CSV conforming to haircut_waste_schema.json."""
    rows: list[dict[str, Any]] = []
    with csv_path.open("r", newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            rows.append(
                {
                    "record_id": row["record_id"],
                    "subject_id": row["subject_id"],
                    "sex": row["sex"],
                    "is_synthetic": str(row.get("is_synthetic", "true")).lower() == "true",
                    "pre_cut_length_cm": float(row["pre_cut_length_cm"]),
                    "hair_density_level": row["hair_density_level"],
                    "hair_texture": row["hair_texture"],
                    "cut_type": row["cut_type"],
                    "length_removed_cm": float(row["length_removed_cm"]),
                    "wet_or_dry": row["wet_or_dry"],
                    "actual_weight_g": float(row["actual_weight_g"]),
                }
            )
    return rows


def records_to_feature_array(records: list[dict[str, Any]]) -> np.ndarray:
    """Convert list of record dicts into object array aligned with FEATURE_COLUMNS."""
    matrix = [[row[col] for col in FEATURE_COLUMNS] for row in records]
    return np.asarray(matrix, dtype=object)


def _build_preprocessor(scale_numeric: bool) -> ColumnTransformer:
    cat_indices = list(range(len(CATEGORICAL_FEATURES)))
    num_indices = list(range(len(CATEGORICAL_FEATURES), len(FEATURE_COLUMNS)))
    numeric_transformer: Any = StandardScaler() if scale_numeric else "passthrough"
    return ColumnTransformer(
        transformers=[
            ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), cat_indices),
            ("num", numeric_transformer, num_indices),
        ]
    )


def build_candidate_pipelines(seed: int = 42) -> dict[str, Pipeline]:
    """Construct sklearn/xgboost candidate pipelines for Module 1 benchmarking."""
    return {
        "ridge": Pipeline(
            steps=[
                ("prep", _build_preprocessor(scale_numeric=True)),
                ("reg", Ridge(alpha=1.0)),
            ]
        ),
        "random_forest": Pipeline(
            steps=[
                ("prep", _build_preprocessor(scale_numeric=False)),
                (
                    "reg",
                    RandomForestRegressor(
                        n_estimators=200,
                        max_depth=12,
                        min_samples_leaf=2,
                        random_state=seed,
                        n_jobs=-1,
                    ),
                ),
            ]
        ),
        "xgboost": Pipeline(
            steps=[
                ("prep", _build_preprocessor(scale_numeric=False)),
                (
                    "reg",
                    XGBRegressor(
                        n_estimators=200,
                        max_depth=5,
                        learning_rate=0.06,
                        subsample=0.85,
                        colsample_bytree=0.9,
                        random_state=seed,
                        n_jobs=2,
                    ),
                ),
            ]
        ),
    }


def _compute_regression_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    return {
        "count": int(y_true.size),
        "mae_g": round(float(mean_absolute_error(y_true, y_pred)), 3),
        "rmse_g": round(float(root_mean_squared_error(y_true, y_pred)), 3),
        "r2": round(float(r2_score(y_true, y_pred)), 4),
    }


def evaluate_predictions_by_sex(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    sexes: np.ndarray,
) -> dict[str, dict[str, float]]:
    """Compute overall, male, and female regression metrics."""
    male_mask = sexes == "male"
    female_mask = sexes == "female"
    result = {"overall": _compute_regression_metrics(y_true, y_pred)}
    if male_mask.any():
        result["male"] = _compute_regression_metrics(y_true[male_mask], y_pred[male_mask])
    if female_mask.any():
        result["female"] = _compute_regression_metrics(y_true[female_mask], y_pred[female_mask])
    return result


def train_and_benchmark(
    records: list[dict[str, Any]],
    artifact_path: Path,
    metrics_path: Path,
    real_records: list[dict[str, Any]] | None = None,
    seed: int = 42,
) -> dict[str, Any]:
    """Run 5-fold stratified CV, select best model, train full fit, and save artifacts."""
    X = records_to_feature_array(records)
    y = np.asarray([float(r["actual_weight_g"]) for r in records], dtype=float)
    sexes = np.asarray([str(r["sex"]) for r in records])
    strata = np.asarray([f"{r['sex']}_{r['cut_type']}" for r in records])

    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=seed)

    cv_results: dict[str, dict[str, dict[str, float]]] = {}

    # 1. Published literature constant heuristic baseline
    const_preds = np.full_like(y, fill_value=LITERATURE_CONSTANT_G, dtype=float)
    cv_results["literature_constant_25g"] = evaluate_predictions_by_sex(y, const_preds, sexes)

    # 2. Candidate ML models via 5-fold stratified CV
    for model_name in ("ridge", "random_forest", "xgboost"):
        oof_preds = np.zeros_like(y, dtype=float)
        for train_idx, val_idx in skf.split(X, strata):
            pipeline = build_candidate_pipelines(seed=seed)[model_name]
            pipeline.fit(X[train_idx], y[train_idx])
            preds = np.clip(pipeline.predict(X[val_idx]), 0.5, None)
            oof_preds[val_idx] = preds
        cv_results[model_name] = evaluate_predictions_by_sex(y, oof_preds, sexes)

    ml_candidates = ("ridge", "random_forest", "xgboost")
    best_model_name = min(ml_candidates, key=lambda m: cv_results[m]["overall"]["mae_g"])

    best_pipeline = build_candidate_pipelines(seed=seed)[best_model_name]
    best_pipeline.fit(X, y)

    model_version = f"{best_model_name}-physics-v1"
    real_validation: dict[str, Any] | None = None
    if real_records:
        X_real = records_to_feature_array(real_records)
        y_real = np.asarray([float(r["actual_weight_g"]) for r in real_records], dtype=float)
        sex_real = np.asarray([str(r["sex"]) for r in real_records])
        real_preds = np.clip(best_pipeline.predict(X_real), 0.5, None)
        real_validation = {
            "count": int(y_real.size),
            "mae_g": round(float(mean_absolute_error(y_real, real_preds)), 3),
            "rmse_g": round(float(root_mean_squared_error(y_real, real_preds)), 3),
            "per_subject": [
                {
                    "subject_id": row["subject_id"],
                    "sex": str(sex_real[idx]),
                    "actual_weight_g": round(float(y_real[idx]), 2),
                    "predicted_weight_g": round(float(real_preds[idx]), 2),
                    "abs_error_g": round(float(abs(real_preds[idx] - y_real[idx])), 2),
                }
                for idx, row in enumerate(real_records)
            ],
        }

    metrics_payload: dict[str, Any] = {
        "module": "module_1_waste_prediction",
        "dataset": {
            "synthetic_count": len(records),
            "male_count": int((sexes == "male").sum()),
            "female_count": int((sexes == "female").sum()),
            "cv_strategy": "5-fold StratifiedKFold (sex + cut_type)",
        },
        "selected_model": best_model_name,
        "model_version": model_version,
        "feature_columns": FEATURE_COLUMNS,
        "cv_results": cv_results,
        "real_validation": real_validation,
        "trained_at": datetime.now(UTC).isoformat(),
    }

    artifact_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {
            "model": best_pipeline,
            "model_name": best_model_name,
            "model_version": model_version,
            "feature_columns": FEATURE_COLUMNS,
            "metrics": metrics_payload,
        },
        artifact_path,
    )

    metrics_path.parent.mkdir(parents=True, exist_ok=True)
    metrics_path.write_text(json.dumps(metrics_payload, indent=2) + "\n", encoding="utf-8")

    return metrics_payload


def main() -> None:
    parser = argparse.ArgumentParser(description="Train and benchmark Module 1 hair waste regression models.")
    parser.add_argument(
        "--csv",
        type=Path,
        default=None,
        help="Optional synthetic CSV path. If omitted, generates fresh dataset to data/raw/synthetic_waste_dataset.csv.",
    )
    parser.add_argument(
        "--real-csv",
        type=Path,
        default=None,
        help="Optional CSV of untouched real weighed haircuts (is_synthetic=false) for holdout validation.",
    )
    parser.add_argument(
        "--artifact",
        type=Path,
        default=Path("ml/artifacts/waste_model.joblib"),
        help="Output joblib model path.",
    )
    parser.add_argument(
        "--metrics",
        type=Path,
        default=Path("ml/artifacts/waste_model_metrics.json"),
        help="Output JSON metrics path.",
    )
    parser.add_argument("--n", type=int, default=800, help="Synthetic sample count if --csv is omitted.")
    parser.add_argument("--seed", type=int, default=42, help="Random seed.")
    args = parser.parse_args()

    if args.csv is not None:
        records = load_records_from_csv(args.csv)
    else:
        records = generate_synthetic_waste_records(n=args.n, seed=args.seed)
        write_synthetic_csv(records, Path("data/raw/synthetic_waste_dataset.csv"))

    real_records: list[dict[str, Any]] | None = None
    if args.real_csv is not None and args.real_csv.exists():
        loaded_real = load_records_from_csv(args.real_csv)
        real_records = [r for r in loaded_real if not r["is_synthetic"]]

    summary = train_and_benchmark(
        records=records,
        artifact_path=args.artifact,
        metrics_path=args.metrics,
        real_records=real_records,
        seed=args.seed,
    )

    print(f"Selected best model: {summary['model_version']}")
    for model_name, splits in summary["cv_results"].items():
        ov = splits["overall"]
        ma = splits.get("male", {})
        fe = splits.get("female", {})
        print(
            f"  {model_name:24s} | Overall MAE={ov['mae_g']:6.3f}g RMSE={ov['rmse_g']:6.3f}g R2={ov['r2']:7.4f} | "
            f"Male MAE={ma.get('mae_g', 0.0):6.3f}g | Female MAE={fe.get('mae_g', 0.0):6.3f}g"
        )
    print(f"Saved model artifact -> {args.artifact}")
    print(f"Saved metrics JSON   -> {args.metrics}")


if __name__ == "__main__":
    main()
