"""SDG 12 waste diversion, longitudinal growth, and model benchmark analytics endpoints."""

import json
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.auth import AuthenticatedUser, get_current_user
from app.db.repository import HiblaRepository, get_repository
from app.db.schemas import AnalyticsSummaryResponse
from app.services.donation_service import (
    DONATION_PROGRAMS,
    GrowthPoint,
    estimate_growth_rate_cm_per_month,
)

router = APIRouter(prefix="/api/v1/analytics", tags=["analytics"])


def _load_ml_benchmark_summary() -> dict[str, Any] | None:
    metrics_path = Path(__file__).resolve().parents[3] / "ml" / "artifacts" / "waste_model_metrics.json"
    if not metrics_path.is_file():
        return None
    try:
        data = json.loads(metrics_path.read_text(encoding="utf-8"))
        selected = data.get("selected_model")
        cv_entry = data.get("cv_results", {}).get(selected, {})
        return {
            "selected_model": selected,
            "model_version": data.get("model_version"),
            "overall_mae_g": cv_entry.get("overall", {}).get("mae_g"),
            "overall_r2": cv_entry.get("overall", {}).get("r2"),
            "male_mae_g": cv_entry.get("male", {}).get("mae_g"),
            "female_mae_g": cv_entry.get("female", {}).get("mae_g"),
        }
    except Exception:
        return None


@router.get("/summary", response_model=AnalyticsSummaryResponse)
def get_analytics_summary(
    current_user: AuthenticatedUser = Depends(get_current_user),
    repo: HiblaRepository = Depends(get_repository),
) -> AnalyticsSummaryResponse:
    """Aggregate real clipping waste, longitudinal growth, donation status, and model metrics."""
    scans = repo.list_scans(current_user.id, limit=200)
    visits = repo.list_visits(current_user.id, limit=500)
    measurements = repo.list_measurements(current_user.id, limit=500)

    donation_plan = None
    try:
        donation_plan = repo.get_donation_plan(current_user.id)
    except HTTPException as exc:
        if exc.status_code != status.HTTP_404_NOT_FOUND:
            raise

    real_visits = [v for v in visits if not v.is_synthetic]
    weighed_visits = [v for v in real_visits if v.actual_weight_g is not None]
    total_weighed_g = round(sum(float(v.actual_weight_g) for v in weighed_visits), 2)

    paired = [v for v in weighed_visits if v.predicted_weight_g is not None]
    mean_abs_error_g = (
        round(
            sum(abs(float(v.predicted_weight_g) - float(v.actual_weight_g)) for v in paired)
            / len(paired),
            2,
        )
        if paired
        else None
    )

    growth_points = [
        GrowthPoint(
            visit_date=m.visit_date,
            length_cm=m.length_cm,
            trim_removed_cm=m.trim_removed_cm,
        )
        for m in measurements
    ]
    growth_est = estimate_growth_rate_cm_per_month(growth_points)

    latest_cm = measurements[-1].length_cm if measurements else None
    latest_in = measurements[-1].length_inches if measurements else None

    bundles_per_wig = None
    if donation_plan and donation_plan.organization:
        prog = DONATION_PROGRAMS.get(donation_plan.organization)
        if prog:
            bundles_per_wig = prog.get("bundles_per_wig")

    return AnalyticsSummaryResponse(
        scan_count=len(scans),
        real_visit_count=len(real_visits),
        weighed_visit_count=len(weighed_visits),
        total_weighed_clippings_g=total_weighed_g,
        mean_abs_error_g=mean_abs_error_g,
        measurement_count=len(measurements),
        latest_length_cm=latest_cm,
        latest_length_inches=latest_in,
        estimated_growth_rate_cm_per_month=growth_est.rate_cm_per_month,
        growth_estimation_mode=growth_est.estimation_mode,
        donation_mode=donation_plan.mode if donation_plan else None,
        donation_organization=donation_plan.organization if donation_plan else None,
        donation_is_eligible=donation_plan.is_eligible if donation_plan else None,
        donation_months_remaining=donation_plan.predicted_months_remaining if donation_plan else None,
        bundles_per_wig=bundles_per_wig,
        ml_benchmark=_load_ml_benchmark_summary(),
    )
