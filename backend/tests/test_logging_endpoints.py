"""Tests for profile, signed storage URLs, scans, measurements, visits, and donation endpoints."""

from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from tests.conftest import USER_A_ID, USER_B_ID, auth_headers, make_hs256_token


def test_profile_get_and_patch(client: TestClient) -> None:
    headers_a = auth_headers(make_hs256_token(sub=USER_A_ID))
    headers_b = auth_headers(make_hs256_token(sub=USER_B_ID))

    initial = client.get("/api/v1/profile/me", headers=headers_a)
    assert initial.status_code == 200
    assert initial.json()["anonymized_code"] is None

    updated = client.patch(
        "/api/v1/profile/me",
        headers=headers_a,
        json={"anonymized_code": "subject_m01", "sex": "male"},
    )
    assert updated.status_code == 200
    assert updated.json()["anonymized_code"] == "subject_m01"
    assert updated.json()["sex"] == "male"

    duplicate = client.patch(
        "/api/v1/profile/me",
        headers=headers_b,
        json={"anonymized_code": "subject_m01"},
    )
    assert duplicate.status_code == 409


def test_signed_upload_and_download_ownership_guards(client: TestClient) -> None:
    headers_a = auth_headers(make_hs256_token(sub=USER_A_ID))
    headers_b = auth_headers(make_hs256_token(sub=USER_B_ID))
    scan_id = str(uuid4())

    upload_resp = client.post(
        "/api/v1/storage/signed-upload",
        headers=headers_a,
        json={"scan_id": scan_id, "angle": "front", "file_extension": "jpg"},
    )
    assert upload_resp.status_code == 200
    object_path = upload_resp.json()["object_path"]
    assert object_path == f"{USER_A_ID}/{scan_id}/front.jpg"

    bad_ext = client.post(
        "/api/v1/storage/signed-upload",
        headers=headers_a,
        json={"scan_id": scan_id, "angle": "front", "file_extension": "exe"},
    )
    assert bad_ext.status_code == 422

    bad_angle = client.post(
        "/api/v1/storage/signed-upload",
        headers=headers_a,
        json={"scan_id": scan_id, "angle": "top_down", "file_extension": "jpg"},
    )
    assert bad_angle.status_code == 422

    own_download = client.post(
        "/api/v1/storage/signed-download",
        headers=headers_a,
        json={"object_path": object_path, "expires_in": 300},
    )
    assert own_download.status_code == 200
    assert own_download.json()["object_path"] == object_path

    cross_user_download = client.post(
        "/api/v1/storage/signed-download",
        headers=headers_b,
        json={"object_path": object_path, "expires_in": 300},
    )
    assert cross_user_download.status_code == 403

    traversal = client.post(
        "/api/v1/storage/signed-download",
        headers=headers_a,
        json={"object_path": f"{USER_A_ID}/../{USER_B_ID}/front.jpg"},
    )
    assert traversal.status_code == 400


def test_hair_scans_create_list_and_ownership(client: TestClient) -> None:
    headers_a = auth_headers(make_hs256_token(sub=USER_A_ID))
    headers_b = auth_headers(make_hs256_token(sub=USER_B_ID))
    scan_id = str(uuid4())

    create_resp = client.post(
        "/api/v1/scans",
        headers=headers_a,
        json={
            "id": scan_id,
            "image_paths_json": {"front": f"{USER_A_ID}/{scan_id}/front.jpg"},
            "detected_face_shape": "Oval",
            "detected_hair_type": "Straight",
            "detected_hair_color_hex": "#2B2118",
            "concern_scores_json": {"dryness": 0.2},
            "calibration_method": "both",
            "measured_length_cm": 36.5,
        },
    )
    assert create_resp.status_code == 201
    assert create_resp.json()["id"] == scan_id

    list_resp = client.get("/api/v1/scans", headers=headers_a)
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 1

    get_own = client.get(f"/api/v1/scans/{scan_id}", headers=headers_a)
    assert get_own.status_code == 200

    get_other = client.get(f"/api/v1/scans/{scan_id}", headers=headers_b)
    assert get_other.status_code == 404


def test_measurements_auto_inches_and_chronological_order(client: TestClient) -> None:
    headers_a = auth_headers(make_hs256_token(sub=USER_A_ID))

    m_later = client.post(
        "/api/v1/measurements",
        headers=headers_a,
        json={
            "visit_date": "2026-02-01",
            "length_cm": 27.94,
            "calibration_method": "tape_measure",
            "condition_notes": "healthy",
            "trim_removed_cm": 0.0,
        },
    )
    assert m_later.status_code == 201
    assert m_later.json()["length_inches"] == 11.0

    m_earlier = client.post(
        "/api/v1/measurements",
        headers=headers_a,
        json={
            "visit_date": "2026-01-15",
            "length_cm": 25.4,
            "calibration_method": "both",
            "condition_notes": "minor_split_ends",
            "trim_removed_cm": 0.5,
        },
    )
    assert m_earlier.status_code == 201
    assert m_earlier.json()["length_inches"] == 10.0

    listed = client.get("/api/v1/measurements", headers=headers_a)
    assert listed.status_code == 200
    dates = [row["visit_date"] for row in listed.json()]
    assert dates == ["2026-01-15", "2026-02-01"]


def test_visits_and_actual_weight_update(client: TestClient) -> None:
    headers_a = auth_headers(make_hs256_token(sub=USER_A_ID))

    create_resp = client.post(
        "/api/v1/visits",
        headers=headers_a,
        json={
            "is_synthetic": False,
            "pre_cut_length_cm": 38.0,
            "hair_density_level": "medium",
            "hair_texture": "wavy",
            "chosen_cut_type": "layered",
            "length_removed_cm": 10.0,
            "wet_or_dry": "dry",
            "predicted_weight_g": 34.2,
        },
    )
    assert create_resp.status_code == 201
    visit_id = create_resp.json()["id"]
    assert create_resp.json()["actual_weight_g"] is None

    patch_resp = client.patch(
        f"/api/v1/visits/{visit_id}/actual-weight",
        headers=headers_a,
        json={"actual_weight_g": 32.8, "notes": "Weighed dry clippings on 0.1g scale"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["actual_weight_g"] == 32.8

    list_resp = client.get("/api/v1/visits", headers=headers_a)
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 1
    assert list_resp.json()[0]["actual_weight_g"] == 32.8


def test_donation_plan_upsert_and_get(client: TestClient) -> None:
    headers_a = auth_headers(make_hs256_token(sub=USER_A_ID))

    initial_get = client.get("/api/v1/donation-plan", headers=headers_a)
    assert initial_get.status_code == 404

    upsert_resp = client.put(
        "/api/v1/donation-plan",
        headers=headers_a,
        json={
            "mode": "donation",
            "organization": "hair_for_hope_ph",
            "target_length_inches": 14.0,
            "is_eligible": False,
            "predicted_months_remaining": 4.5,
            "consent_acknowledged": True,
        },
    )
    assert upsert_resp.status_code == 200
    assert upsert_resp.json()["organization"] == "hair_for_hope_ph"
    assert upsert_resp.json()["target_length_inches"] == 14.0

    fetched = client.get("/api/v1/donation-plan", headers=headers_a)
    assert fetched.status_code == 200
    assert fetched.json()["predicted_months_remaining"] == 4.5
    assert fetched.json()["consent_acknowledged"] is True


def test_logging_endpoints_enforce_cross_field_weight_and_whitespace_bounds(
    client: TestClient,
) -> None:
    headers_a = auth_headers(make_hs256_token(sub=USER_A_ID))

    bad_profile = client.patch(
        "/api/v1/profile/me",
        headers=headers_a,
        json={"anonymized_code": "   "},
    )
    assert bad_profile.status_code == 422

    bad_measurement = client.post(
        "/api/v1/measurements",
        headers=headers_a,
        json={
            "visit_date": "2026-02-10",
            "length_cm": 30.0,
            "calibration_method": "tape_measure",
            "condition_notes": "   ",
            "trim_removed_cm": 0.0,
        },
    )
    assert bad_measurement.status_code == 422

    bad_visit = client.post(
        "/api/v1/visits",
        headers=headers_a,
        json={
            "is_synthetic": False,
            "pre_cut_length_cm": 8.0,
            "hair_density_level": "medium",
            "hair_texture": "straight",
            "chosen_cut_type": "trim",
            "length_removed_cm": 10.0,
        },
    )
    assert bad_visit.status_code == 422

    valid_visit = client.post(
        "/api/v1/visits",
        headers=headers_a,
        json={
            "is_synthetic": False,
            "pre_cut_length_cm": 30.0,
            "hair_density_level": "medium",
            "hair_texture": "straight",
            "chosen_cut_type": "trim",
            "length_removed_cm": 5.0,
        },
    )
    assert valid_visit.status_code == 201
    visit_id = valid_visit.json()["id"]

    neg_weight = client.patch(
        f"/api/v1/visits/{visit_id}/actual-weight",
        headers=headers_a,
        json={"actual_weight_g": -1.0},
    )
    assert neg_weight.status_code == 422

    excess_weight = client.patch(
        f"/api/v1/visits/{visit_id}/actual-weight",
        headers=headers_a,
        json={"actual_weight_g": 2001.0},
    )
    assert excess_weight.status_code == 422


@pytest.mark.parametrize("target", [None, 3.9, 36.1])
def test_custom_target_bounds(client: TestClient, target: float | None) -> None:
    headers = auth_headers(make_hs256_token(sub=USER_A_ID))
    payload = {"mode": "donation", "organization": "custom", "target_length_inches": target}
    assert client.put("/api/v1/donation-plan", headers=headers, json=payload).status_code == 422
    assert client.post("/api/v1/donation-plan/assess", headers=headers, json=payload).status_code == 422


def test_reject_invalid_scan_choices_and_blank_visit_notes(client: TestClient) -> None:
    headers = auth_headers(make_hs256_token(sub=USER_A_ID))
    for field in ("detected_face_shape", "detected_hair_type"):
        response = client.post("/api/v1/scans", headers=headers, json={field: "unknown"})
        assert response.status_code == 422
        assert response.json()["detail"][0]["loc"][-1] == field

    visit = {
        "pre_cut_length_cm": 32,
        "length_removed_cm": 5,
        "hair_density_level": "medium",
        "hair_texture": "wavy",
        "chosen_cut_type": "trim",
        "notes": "   ",
    }
    response = client.post("/api/v1/visits", headers=headers, json=visit)
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"][-1] == "notes"
