"""Tests for Module 1 synthetic data generator, waste predictor, and prediction/visit endpoints."""

import sys
from pathlib import Path
from uuid import uuid4

from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from app.core.config import Settings, get_settings
from app.main import app
from app.ml.waste_predictor import WastePredictor, get_waste_predictor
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
