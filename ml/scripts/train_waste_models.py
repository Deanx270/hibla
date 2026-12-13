"""Benchmark direct and physics-residual clipping models and calibrate prediction intervals."""

from __future__ import annotations

import argparse
import csv
import json
import math
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from sklearn.base import clone
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.model_selection import StratifiedKFold, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from xgboost import XGBRegressor

from backend.app.ml.waste_math import (
    CATEGORICAL_FEATURES,
    FEATURE_COLUMNS,
    mass_interval,
    physics_estimate_weight_g,
)
from ml.scripts.generate_synthetic_waste_data import (
    generate_synthetic_waste_records,
    write_synthetic_csv,
)

TARGET_COVERAGE = 0.90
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


def physics_predictions(records: list[dict[str, Any]]) -> np.ndarray:
    return np.array([
        physics_estimate_weight_g(**{key: row[key] for key in FEATURE_COLUMNS})
        for row in records
    ])


def conformal_quantile(actual: np.ndarray, predicted: np.ndarray) -> float:
    """Finite-sample split conformal rank, with no quantile interpolation."""
    scores = np.abs(actual - predicted) / predicted
    rank = math.ceil((scores.size + 1) * TARGET_COVERAGE)
    if rank > scores.size:
        raise ValueError("90% split conformal requires at least 9 calibration records.")
    return float(np.partition(scores, rank - 1)[rank - 1])


def interval_metrics(actual: np.ndarray, predicted: np.ndarray, sexes: np.ndarray,
                     quantile: float) -> dict[str, dict[str, float]]:
    lower, upper = np.array([mass_interval(float(p), quantile) for p in predicted]).T
    covered = (lower <= actual) & (actual <= upper)
    widths = upper - lower
    result = {}
    for label in ("overall", "male", "female"):
        mask = np.ones(actual.size, dtype=bool) if label == "overall" else sexes == label
        if mask.any():
            result[label] = {
                "count": int(mask.sum()),
                "empirical_coverage": round(float(covered[mask].mean()), 5),
                "mean_interval_width_g": round(float(widths[mask].mean()), 3),
            }
    return result


def train_and_benchmark(
    records: list[dict[str, Any]],
    artifact_path: Path,
    metrics_path: Path,
    real_records: list[dict[str, Any]] | None = None,
    seed: int = 42,
) -> dict[str, Any]:
    """Select and fit on 60%, calibrate on 20%, then evaluate on untouched 20%."""
    X = records_to_feature_array(records)
    y = np.asarray([float(r["actual_weight_g"]) for r in records], dtype=float)
    sexes = np.asarray([str(r["sex"]) for r in records])
    physics = physics_predictions(records)
    fit, reserved = train_test_split(np.arange(len(y)), test_size=0.4, random_state=seed)
    calibration, test = np.array_split(reserved, 2)
    if calibration.size < 9:
        raise ValueError("Supply at least 9 calibration examples (45 total records recommended).")

    # Keep model selection independent of both calibration scores and test labels.
    strata = np.asarray([f"{records[i]['sex']}_{records[i]['cut_type']}" for i in fit])
    stratify_by = "sex + cut_type"
    if np.unique(strata, return_counts=True)[1].min() < 5:
        strata = sexes[fit]
        stratify_by = "sex"
    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=seed)
    folds = list(skf.split(X[fit], strata))

    def evaluate(predictions: np.ndarray) -> dict[str, dict[str, float]]:
        return evaluate_predictions_by_sex(y[fit], predictions, sexes[fit])

    cv_results = {
        "literature_constant_25g": evaluate(np.full(fit.size, LITERATURE_CONSTANT_G)),
        "physics": evaluate(physics[fit]),
    }
    candidates = {}
    for name, estimator in build_candidate_pipelines(seed).items():
        for mode in ("direct", "residual"):
            key = name if mode == "direct" else f"{name}_residual"
            offset = physics if mode == "residual" else np.zeros_like(y)
            target = y - offset
            oof = np.empty(fit.size)
            for train, validation in folds:
                pipeline = clone(estimator).fit(X[fit[train]], target[fit[train]])
                idx = fit[validation]
                oof[validation] = np.maximum(0.5, pipeline.predict(X[idx]) + offset[idx])
            cv_results[key] = evaluate(oof)
            candidates[key] = (mean_absolute_error(y[fit], oof), estimator, mode)

    best_model_name = min(candidates, key=lambda key: candidates[key][0])
    _, best_pipeline, mode = candidates[best_model_name]
    residual = mode == "residual"
    best_pipeline.fit(X[fit], (y - physics if residual else y)[fit])

    def predict(features: np.ndarray, baseline: np.ndarray) -> np.ndarray:
        return np.maximum(0.5, best_pipeline.predict(features) + (baseline if residual else 0.0))

    quantile = conformal_quantile(y[calibration], predict(X[calibration], physics[calibration]))
    conformal = {
        "method": "split_conformal",
        "normalization": "predicted_weight_g",
        "target_coverage": TARGET_COVERAGE,
        "calibration_count": int(calibration.size),
        "quantile": quantile,
    }
    test_predictions = predict(X[test], physics[test])
    model_version = f"{best_model_name}-conformal-v2"
    real_validation: dict[str, Any] | None = None
    if real_records:
        X_real = records_to_feature_array(real_records)
        y_real = np.asarray([float(r["actual_weight_g"]) for r in real_records], dtype=float)
        sex_real = np.asarray([str(r["sex"]) for r in real_records])
        real_preds = predict(X_real, physics_predictions(real_records))
        real_validation = {
            "count": int(y_real.size),
            "mae_g": round(float(mean_absolute_error(y_real, real_preds)), 3),
            "rmse_g": round(float(root_mean_squared_error(y_real, real_preds)), 3),
            "intervals": interval_metrics(y_real, real_preds, sex_real, quantile),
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
            "seed": seed,
            "fit_count": int(fit.size),
            "calibration_count": int(calibration.size),
            "test_count": int(test.size),
            "cv_strategy": f"5-fold StratifiedKFold ({stratify_by})",
        },
        "selected_model": best_model_name,
        "model_version": model_version,
        "feature_columns": FEATURE_COLUMNS,
        "prediction_mode": mode,
        "cv_results": cv_results,
        "conformal": {
            **conformal,
            "test": interval_metrics(y[test], test_predictions, sexes[test], quantile),
        },
        "real_validation": real_validation,
        "trained_at": datetime.now(UTC).isoformat(),
    }

    artifact_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {
            "model": best_pipeline,
            "prediction_mode": mode,
            "conformal": conformal,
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
    for group, stats in summary["conformal"]["test"].items():
        print(f"  {group:8s} | Test coverage={stats['empirical_coverage']:.1%} "
              f"mean width={stats['mean_interval_width_g']:.3f}g")
    print(f"Saved model artifact -> {args.artifact}")
    print(f"Saved metrics JSON   -> {args.metrics}")


if __name__ == "__main__":
    main()
