"""Tests for Module 4 scenario haircut ranking, SDG 12 analytics summary, and Colab notebooks."""

import json
from pathlib import Path

from fastapi.testclient import TestClient

from tests.conftest import USER_A_ID, auth_headers, make_hs256_token

REPO_ROOT = Path(__file__).resolve().parents[2]


def test_scenario_1_split_ends_prioritizes_damage_removal(client: TestClient) -> None:
    headers = auth_headers(make_hs256_token(sub=USER_A_ID))
    resp = client.post(
        "/api/v1/recommendations/rank",
        headers=headers,
        json={
            "sex": "female",
            "current_length_cm": 42.0,
            "hair_texture": "wavy",
            "hair_density_level": "medium",
            "face_shape": "Oval",
            "primary_concern": "severe_split_ends",
            "length_preference": "moderate",
            "maintenance_preference": "low",
            "donation_goal": "none",
            "top_k": 5,
        },
    )
    assert resp.status_code == 200
    recs = resp.json()["recommendations"]
    assert len(recs) == 5
    ranks = {item["template_id"]: item["rank"] for item in recs}
    assert recs[0]["template_id"] == "medium_blunt_reset"
    assert ranks["medium_blunt_reset"] < ranks["long_minimal_trim"]


def test_scenario_2_healthy_hair_preserves_length(client: TestClient) -> None:
    headers = auth_headers(make_hs256_token(sub=USER_A_ID))
    resp = client.post(
        "/api/v1/recommendations/rank",
        headers=headers,
        json={
            "sex": "female",
            "current_length_cm": 42.0,
            "hair_texture": "straight",
            "hair_density_level": "medium",
            "face_shape": "Oval",
            "primary_concern": "healthy",
            "length_preference": "preserve",
            "maintenance_preference": "low",
            "donation_goal": "none",
        },
    )
    assert resp.status_code == 200
    recs = resp.json()["recommendations"]
    assert recs[0]["template_id"] in {"long_minimal_trim", "long_layered_trim"}
    assert recs[0]["estimated_removal_cm"] <= 6.5


def test_scenario_3_donation_goals_growing_vs_ready(client: TestClient) -> None:
    headers = auth_headers(make_hs256_token(sub=USER_A_ID))

    growing_resp = client.post(
        "/api/v1/recommendations/rank",
        headers=headers,
        json={
            "sex": "female",
            "current_length_cm": 30.0,
            "hair_texture": "straight",
            "hair_density_level": "medium",
            "face_shape": "Oval",
            "primary_concern": "healthy",
            "length_preference": "preserve",
            "maintenance_preference": "low",
            "donation_goal": "growing_to_donate",
        },
    )
    assert growing_resp.status_code == 200
    growing_top = growing_resp.json()["recommendations"][0]
    assert growing_top["template_id"] == "long_minimal_trim"
    assert growing_top["estimated_removal_cm"] <= 3.0

    ready_resp = client.post(
        "/api/v1/recommendations/rank",
        headers=headers,
        json={
            "sex": "female",
            "current_length_cm": 42.0,
            "hair_texture": "straight",
            "hair_density_level": "medium",
            "face_shape": "Oval",
            "primary_concern": "healthy",
            "length_preference": "moderate",
            "maintenance_preference": "low",
            "donation_goal": "ready_to_donate",
        },
    )
    assert ready_resp.status_code == 200
    ready_top = ready_resp.json()["recommendations"][0]
    assert ready_top["template_id"] == "donation_chop_bob"


def test_male_subject_recommendations_return_valid_glb_templates(client: TestClient) -> None:
    headers = auth_headers(make_hs256_token(sub=USER_A_ID))
    resp = client.post(
        "/api/v1/recommendations/rank",
        headers=headers,
        json={
            "sex": "male",
            "current_length_cm": 14.0,
            "hair_texture": "straight",
            "hair_density_level": "medium",
            "face_shape": "Square",
            "primary_concern": "dry",
            "length_preference": "moderate",
            "maintenance_preference": "low",
            "donation_goal": "none",
            "top_k": 3,
        },
    )
    assert resp.status_code == 200
    recs = resp.json()["recommendations"]
    assert len(recs) == 3
    for item in recs:
        assert item["glb_asset_path"].startswith("/models/haircuts/")
        assert item["glb_asset_path"].endswith(".glb")
        assert item["estimated_clipping_weight_g"] > 0.0


def test_analytics_summary_empty_and_populated_excludes_synthetic_visits(
    client: TestClient,
) -> None:
    headers = auth_headers(make_hs256_token(sub=USER_A_ID))

    # Empty state (404-safe when no donation plan exists)
    empty = client.get("/api/v1/analytics/summary", headers=headers)
    assert empty.status_code == 200
    empty_body = empty.json()
    assert empty_body["real_visit_count"] == 0
    assert empty_body["total_weighed_clippings_g"] == 0.0
    assert empty_body["donation_mode"] is None
    assert empty_body["ml_benchmark"] is not None
    metrics = json.loads((REPO_ROOT / "ml/artifacts/waste_model_metrics.json").read_text())
    winner = metrics["selected_model"]
    assert empty_body["ml_benchmark"]["selected_model"] == winner
    assert empty_body["ml_benchmark"]["overall_mae_g"] == metrics["cv_results"][winner]["overall"]["mae_g"]

    # Log 2 real visits + 1 synthetic visit (synthetic must be excluded from totals)
    client.post(
        "/api/v1/visits",
        headers=headers,
        json={
            "is_synthetic": False,
            "pre_cut_length_cm": 38.0,
            "hair_density_level": "medium",
            "hair_texture": "wavy",
            "chosen_cut_type": "layered",
            "length_removed_cm": 10.0,
            "predicted_weight_g": 30.0,
            "actual_weight_g": 32.0,
        },
    )
    client.post(
        "/api/v1/visits",
        headers=headers,
        json={
            "is_synthetic": False,
            "pre_cut_length_cm": 16.0,
            "hair_density_level": "medium",
            "hair_texture": "straight",
            "chosen_cut_type": "fade",
            "length_removed_cm": 5.0,
            "predicted_weight_g": 15.0,
            "actual_weight_g": 13.0,
        },
    )
    client.post(
        "/api/v1/visits",
        headers=headers,
        json={
            "is_synthetic": True,
            "pre_cut_length_cm": 40.0,
            "hair_density_level": "high",
            "hair_texture": "straight",
            "chosen_cut_type": "full_cut",
            "length_removed_cm": 25.0,
            "predicted_weight_g": 100.0,
            "actual_weight_g": 999.0,
        },
    )

    # Log 2 longitudinal measurements and a donation plan
    client.post(
        "/api/v1/measurements",
        headers=headers,
        json={
            "visit_date": "2026-01-01",
            "length_cm": 30.0,
            "calibration_method": "tape_measure",
            "condition_notes": "healthy",
        },
    )
    client.post(
        "/api/v1/measurements",
        headers=headers,
        json={
            "visit_date": "2026-02-01",
            "length_cm": 31.4,
            "calibration_method": "tape_measure",
            "condition_notes": "healthy",
        },
    )
    client.put(
        "/api/v1/donation-plan",
        headers=headers,
        json={
            "mode": "donation",
            "organization": "hair_for_hope_ph",
            "target_length_inches": 14.0,
            "is_eligible": False,
            "predicted_months_remaining": 3.2,
            "consent_acknowledged": True,
        },
    )

    summary = client.get("/api/v1/analytics/summary", headers=headers)
    assert summary.status_code == 200
    body = summary.json()
    assert body["real_visit_count"] == 2
    assert body["weighed_visit_count"] == 2
    assert body["total_weighed_clippings_g"] == 45.0
    assert body["mean_abs_error_g"] == 2.0
    assert body["measurement_count"] == 2
    assert body["latest_length_cm"] == 31.4
    assert body["growth_estimation_mode"] == "personalized_empirical_bayes"
    assert body["donation_organization"] == "hair_for_hope_ph"
    assert body["bundles_per_wig"] == 9


def test_all_colab_notebooks_are_valid_nbformat_v4_json() -> None:
    notebooks_dir = REPO_ROOT / "ml" / "notebooks"
    nb_files = sorted(notebooks_dir.glob("*.ipynb"))
    assert len(nb_files) == 5
    for nb_file in nb_files:
        data = json.loads(nb_file.read_text(encoding="utf-8"))
        assert data.get("nbformat") == 4
        assert len(data.get("cells", [])) >= 3
