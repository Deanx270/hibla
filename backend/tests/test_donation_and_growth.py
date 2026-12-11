"""Tests for Module 2 donation eligibility, selling report, and longitudinal growth prediction."""

from datetime import date, timedelta

from fastapi.testclient import TestClient

from app.services.donation_service import (
    ASIAN_HAIR_PRIOR_CM_PER_MONTH,
    CM_PER_INCH,
    GrowthPoint,
    assess_donation_or_selling,
    estimate_growth_rate_cm_per_month,
)
from tests.conftest import USER_A_ID, auth_headers, make_hs256_token


def test_hair_for_hope_and_strand_up_thresholds() -> None:
    # Hair for Hope PH: 14.0 inches (35.56 cm), 9 bundles = 1 wig
    hfh_ineligible = assess_donation_or_selling(
        mode="donation",
        current_length_cm=13.9 * CM_PER_INCH,
        condition_notes="healthy",
        organization="hair_for_hope_ph",
    )
    assert hfh_ineligible["length_eligible"] is False
    assert hfh_ineligible["is_eligible"] is False
    assert hfh_ineligible["bundles_per_wig"] == 9
    assert hfh_ineligible["predicted_months_remaining"] > 0.0

    hfh_eligible = assess_donation_or_selling(
        mode="donation",
        current_length_cm=14.0 * CM_PER_INCH,
        condition_notes="healthy",
        organization="hair_for_hope_ph",
    )
    assert hfh_eligible["length_eligible"] is True
    assert hfh_eligible["is_eligible"] is True
    assert hfh_eligible["predicted_months_remaining"] == 0.0

    # Strand Up for Cancer: 10.0 inches
    sufc_ineligible = assess_donation_or_selling(
        mode="donation",
        current_length_cm=9.9 * CM_PER_INCH,
        condition_notes="healthy",
        organization="strand_up_for_cancer",
    )
    assert sufc_ineligible["is_eligible"] is False

    sufc_eligible = assess_donation_or_selling(
        mode="donation",
        current_length_cm=10.0 * CM_PER_INCH,
        condition_notes="healthy",
        organization="strand_up_for_cancer",
    )
    assert sufc_eligible["is_eligible"] is True


def test_severe_split_ends_blocks_eligibility_even_at_required_length() -> None:
    result = assess_donation_or_selling(
        mode="donation",
        current_length_cm=15.0 * CM_PER_INCH,
        condition_notes="severe_split_ends",
        organization="hair_for_hope_ph",
    )
    assert result["length_eligible"] is True
    assert result["condition_ready"] is False
    assert result["is_eligible"] is False


def test_selling_mode_returns_structured_report() -> None:
    result = assess_donation_or_selling(
        mode="selling",
        current_length_cm=42.0,
        condition_notes="minor_split_ends",
        hair_texture="straight",
        hair_density_level="high",
    )
    report = result["selling_report"]
    assert report is not None
    assert report["recommended_trim_for_clean_ends_cm"] == 1.5
    assert report["estimated_sellable_length_inches"] == round((42.0 - 1.5) / CM_PER_INCH, 2)
    assert report["hair_texture"] == "straight"
    assert report["hair_density_level"] == "high"


def test_longitudinal_growth_estimator_prior_and_trim_compensation() -> None:
    # 0 or 1 measurement -> clinical prior
    est_empty = estimate_growth_rate_cm_per_month([])
    assert est_empty.estimation_mode == "clinical_prior"
    assert est_empty.rate_cm_per_month == ASIAN_HAIR_PRIOR_CM_PER_MONTH

    start = date(2026, 1, 1)
    est_single = estimate_growth_rate_cm_per_month(
        [GrowthPoint(visit_date=start, length_cm=30.0)]
    )
    assert est_single.estimation_mode == "clinical_prior"

    # Multi-visit sequence growing at ~1.6 cm/month with a 3.0 cm trim at week 6
    pts = [
        GrowthPoint(visit_date=start, length_cm=30.0, trim_removed_cm=0.0),
        GrowthPoint(visit_date=start + timedelta(days=30), length_cm=31.6, trim_removed_cm=0.0),
        GrowthPoint(visit_date=start + timedelta(days=60), length_cm=30.2, trim_removed_cm=3.0),
        GrowthPoint(visit_date=start + timedelta(days=90), length_cm=31.8, trim_removed_cm=0.0),
    ]
    est_trim = estimate_growth_rate_cm_per_month(pts)
    assert est_trim.estimation_mode == "personalized_empirical_bayes"
    assert est_trim.observed_rate_cm_per_month is not None
    assert 1.5 <= est_trim.observed_rate_cm_per_month <= 1.7
    assert est_trim.rate_cm_per_month > ASIAN_HAIR_PRIOR_CM_PER_MONTH


def test_donation_assess_endpoint_requires_length_and_persists_plan(
    client: TestClient,
) -> None:
    headers = auth_headers(make_hs256_token(sub=USER_A_ID))

    # No current_length_cm and no logged measurements -> 400
    missing = client.post(
        "/api/v1/donation-plan/assess",
        headers=headers,
        json={"mode": "donation", "organization": "hair_for_hope_ph"},
    )
    assert missing.status_code == 400

    # Log 2 biweekly measurements first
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

    assess = client.post(
        "/api/v1/donation-plan/assess",
        headers=headers,
        json={
            "mode": "donation",
            "organization": "hair_for_hope_ph",
            "condition_notes": "healthy",
            "consent_acknowledged": True,
            "save_plan": True,
        },
    )
    assert assess.status_code == 200
    body = assess.json()
    assert body["current_length_cm"] == 31.4
    assert body["estimation_mode"] == "personalized_empirical_bayes"
    assert body["is_eligible"] is False
    assert body["bundles_per_wig"] == 9
    assert body["plan_saved"] is True

    stored = client.get("/api/v1/donation-plan", headers=headers)
    assert stored.status_code == 200
    assert stored.json()["organization"] == "hair_for_hope_ph"
    assert stored.json()["target_length_inches"] == 14.0
    assert stored.json()["consent_acknowledged"] is True
