"""Tests for Module 1 synthetic data generator, waste predictor, and prediction/visit endpoints."""

import json
import sys
from pathlib import Path
from uuid import uuid4

import joblib
import numpy as np
import pytest
from fastapi.testclient import TestClient
from sklearn.dummy import DummyRegressor
from sklearn.model_selection import train_test_split

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from app.core.config import Settings, get_settings
from app.main import app
from app.ml.waste_predictor import WastePredictor, get_waste_predictor, physics_estimate_weight_g
from ml.scripts import train_waste_models as training
from ml.scripts.generate_synthetic_waste_data import (
    generate_synthetic_waste_records,
    summarize_records,
)
from tests.conftest import (
    TEST_HEALTH_TOKEN,
    TEST_HS256_SECRET,
    TEST_SUPABASE_URL,
    USER_A_ID,
    InMemoryRepository,
    auth_headers,
    make_hs256_token,
)


def test_synthetic_generator_balanced_and_within_schema_bounds() -> None:
    records = generate_synthetic_waste_records(n=100, seed=42)
    assert len(records) == 100
    stats = summarize_records(records)
    assert stats["male"]["count"] == 50
    assert stats["female"]["count"] == 50

    for row in records:
        assert row["is_synthetic"] is True
        assert row["actual_weight_g"] >= 0.5
        assert 1.0 <= row["pre_cut_length_cm"] <= 150.0
        assert 0.2 <= row["length_removed_cm"] < row["pre_cut_length_cm"]


def test_waste_prediction_endpoint_trained_and_fallback_modes(
    client: TestClient, test_settings: Settings
) -> None:
    headers = auth_headers(make_hs256_token(sub=USER_A_ID))
    payload = {
        "sex": "female",
        "pre_cut_length_cm": 40.0,
        "hair_density_level": "medium",
        "hair_texture": "wavy",
        "cut_type": "layered",
        "length_removed_cm": 10.0,
        "wet_or_dry": "dry",
    }

    # 1. Default trained model (when ml/artifacts/waste_model.joblib exists)
    resp = client.post("/api/v1/predictions/waste", headers=headers, json=payload)
    assert resp.status_code == 200
    body = resp.json()
    assert body["predicted_weight_g"] > 5.0
    assert body["expected_range_min_g"] <= body["predicted_weight_g"] <= body["expected_range_max_g"]
    assert body["history_calibrated"] is False
    assert body["calibration_factor"] == 1.0

    # 2. Explicit physics fallback mode when .joblib artifact is absent
    fallback_predictor = WastePredictor(model_path="nonexistent/missing_waste_model.joblib")
    app.dependency_overrides[get_waste_predictor] = lambda: fallback_predictor
    fallback_resp = client.post("/api/v1/predictions/waste", headers=headers, json=payload)
    assert fallback_resp.status_code == 200
    fb_body = fallback_resp.json()
    assert fb_body["model_version"] == "physics-fallback-v1"
    assert fb_body["predicted_weight_g"] > 5.0

    # Restore settings override cleanly (client fixture clears overrides on teardown)
    app.dependency_overrides[get_settings] = lambda: test_settings


def test_waste_prediction_history_calibration_and_clamping(
    client: TestClient, repo: InMemoryRepository
) -> None:
    headers = auth_headers(make_hs256_token(sub=USER_A_ID))

    # Log 2 real prior visits where actual clippings were ~1.20x predicted
    for actual, predicted in [(24.0, 20.0), (36.0, 30.0)]:
        r = client.post(
            "/api/v1/visits",
            headers=headers,
            json={
                "is_synthetic": False,
                "pre_cut_length_cm": 35.0,
                "hair_density_level": "medium",
                "hair_texture": "straight",
                "chosen_cut_type": "trim",
                "length_removed_cm": 5.0,
                "predicted_weight_g": predicted,
                "actual_weight_g": actual,
            },
        )
        assert r.status_code == 201

    # Also insert a synthetic row with extreme ratio — must be ignored by calibration
    client.post(
        "/api/v1/visits",
        headers=headers,
        json={
            "is_synthetic": True,
            "pre_cut_length_cm": 35.0,
            "hair_density_level": "medium",
            "hair_texture": "straight",
            "chosen_cut_type": "trim",
            "length_removed_cm": 5.0,
            "predicted_weight_g": 10.0,
            "actual_weight_g": 99.0,
        },
    )

    base_req = {
        "sex": "female",
        "pre_cut_length_cm": 35.0,
        "hair_density_level": "medium",
        "hair_texture": "straight",
        "cut_type": "trim",
        "length_removed_cm": 5.0,
        "use_history_calibration": False,
    }
    uncalibrated = client.post("/api/v1/predictions/waste", headers=headers, json=base_req).json()
    calibrated = client.post(
        "/api/v1/predictions/waste",
        headers=headers,
        json={**base_req, "use_history_calibration": True},
    ).json()

    assert calibrated["history_calibrated"] is True
    assert calibrated["history_sample_count"] == 2
    assert calibrated["calibration_factor"] == 1.2
    assert calibrated["predicted_weight_g"] > uncalibrated["predicted_weight_g"]


def test_visit_create_auto_populates_predicted_weight_when_omitted(
    client: TestClient,
) -> None:
    headers = auth_headers(make_hs256_token(sub=USER_A_ID))
    client.patch(
        "/api/v1/profile/me",
        headers=headers,
        json={"anonymized_code": "subject_m01", "sex": "male"},
    )

    resp = client.post(
        "/api/v1/visits",
        headers=headers,
        json={
            "is_synthetic": False,
            "pre_cut_length_cm": 14.0,
            "hair_density_level": "medium",
            "hair_texture": "straight",
            "chosen_cut_type": "fade",
            "length_removed_cm": 5.5,
        },
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["predicted_weight_g"] is not None
    assert body["predicted_weight_g"] > 1.0
    assert body["actual_weight_g"] is None


CUT = {
    "sex": "female", "pre_cut_length_cm": 40.0, "hair_density_level": "medium",
    "hair_texture": "wavy", "cut_type": "layered", "length_removed_cm": 10.0,
}


def test_negative_residual_is_added_before_mass_floor(tmp_path: Path) -> None:
    path = tmp_path / "residual.joblib"
    model = DummyRegressor(strategy="constant", constant=-3.5).fit([[0]], [0])
    joblib.dump({
        "model": model, "prediction_mode": "residual", "conformal": {"quantile": 0.25}
    }, path)
    predictor = WastePredictor(str(path))
    result = predictor.predict(**CUT)
    expected = round(physics_estimate_weight_g(**CUT) - 3.5, 2)
    assert result["predicted_weight_g"] == expected
    assert 0 <= expected * 0.75 - result["expected_range_min_g"] < 0.011
    assert 0 <= result["expected_range_max_g"] - expected * 1.25 < 0.011
    tiny = predictor.predict(**{**CUT, "length_removed_cm": 0.2})
    assert tiny["predicted_weight_g"] == 0.5
    assert tiny["expected_range_min_g"] <= 0.5 <= tiny["expected_range_max_g"]


def test_missing_and_legacy_waste_bundles(tmp_path: Path) -> None:
    path = tmp_path / "waste.joblib"
    result = WastePredictor(str(path)).predict(**CUT)
    expected = physics_estimate_weight_g(**CUT)
    assert result["model_version"] == "physics-fallback-v1"
    assert result["predicted_weight_g"] == expected
    assert result["expected_range_min_g"] == round(expected * 0.85, 2)
    assert result["expected_range_max_g"] == round(expected * 1.15, 2)

    model = DummyRegressor(strategy="constant", constant=20).fit([[0]], [0])
    joblib.dump({"model": model, "model_version": "old-direct"}, path)
    legacy = WastePredictor(str(path)).predict(**CUT)
    assert legacy["model_version"] == "old-direct"
    assert legacy["predicted_weight_g"] == 20
    assert (legacy["expected_range_min_g"], legacy["expected_range_max_g"]) == (17, 23)


def test_conformal_rank_uses_finite_sample_correction() -> None:
    predictions = np.arange(1, 21, dtype=float)
    actual = predictions * (1 + predictions / 100)
    # ceil(21 * .90) = 19. Only the largest relative error falls outside.
    assert training.conformal_quantile(actual, predictions) == pytest.approx(0.19)
    with pytest.raises(ValueError, match="calibration"):
        training.conformal_quantile(actual[:8], predictions[:8])


def test_exported_conformal_coverage_matches_untouched_predictions(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    records = generate_synthetic_waste_records(n=400, seed=42)
    path = tmp_path / "model.joblib"
    metrics_path = tmp_path / "metrics.json"
    # Exercise all six fits cheaply, without depending on a pre-existing artifact.
    pipelines = training.build_candidate_pipelines()
    for name in ("random_forest", "xgboost"):
        pipelines[name].set_params(reg__n_estimators=5, reg__n_jobs=1)
    monkeypatch.setattr(training, "build_candidate_pipelines", lambda seed: pipelines)
    training.train_and_benchmark(records, path, metrics_path)
    metrics = json.loads(metrics_path.read_text())
    bundle = joblib.load(path)
    for name in pipelines:
        for key in (name, name + "_residual"):
            splits = metrics["cv_results"][key]
            assert splits["overall"]["count"] == 240
            assert splits["male"]["count"] + splits["female"]["count"] == 240
    assert bundle["conformal"]["target_coverage"] == 0.9
    assert bundle["conformal"]["calibration_count"] == 80
    assert bundle["conformal"]["quantile"] == metrics["conformal"]["quantile"]

    _, reserved = train_test_split(np.arange(len(records)), test_size=0.4, random_state=42)
    calibration, test = np.array_split(reserved, 2)
    rows = [records[i] for i in calibration]
    predicted = bundle["model"].predict(training.records_to_feature_array(rows))
    if bundle["prediction_mode"] == "residual":
        predicted += training.physics_predictions(rows)
    predicted = np.maximum(0.5, predicted)
    scores = sorted(abs(row["actual_weight_g"] - p) / p for row, p in zip(rows, predicted))
    assert bundle["conformal"]["quantile"] == pytest.approx(scores[72])

    predictor = WastePredictor(str(path))
    covered, widths = [], []
    for i in test:
        row = records[i]
        result = predictor.predict(**{k: row[k] for k in training.FEATURE_COLUMNS})
        assert result["model_version"] == metrics["model_version"]
        lower, upper = result["expected_range_min_g"], result["expected_range_max_g"]
        assert 0 <= lower <= result["predicted_weight_g"] <= upper
        covered.append(lower <= row["actual_weight_g"] <= upper)
        widths.append(upper - lower)
    overall = metrics["conformal"]["test"]["overall"]
    assert overall["count"] == len(test)
    assert overall["empirical_coverage"] == pytest.approx(np.mean(covered), abs=1e-5)
    assert overall["mean_interval_width_g"] == pytest.approx(np.mean(widths), abs=0.00051)


def test_waste_prediction_rejects_removal_exceeding_pre_cut(client: TestClient) -> None:
    headers = auth_headers(make_hs256_token(sub=USER_A_ID))
    resp = client.post(
        "/api/v1/predictions/waste",
        headers=headers,
        json={**CUT, "pre_cut_length_cm": 10.0, "length_removed_cm": 12.0},
    )
    assert resp.status_code == 422
    assert "length_removed_cm cannot exceed pre_cut_length_cm" in resp.text
