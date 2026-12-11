"""Optional hair donation and selling plan endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.auth import AuthenticatedUser, get_current_user
from app.db.repository import HiblaRepository, get_repository
from app.db.schemas import (
    DonationAssessRequest,
    DonationAssessResponse,
    DonationPlanResponse,
    DonationPlanUpsert,
)
from app.services.donation_service import GrowthPoint, assess_donation_or_selling

router = APIRouter(prefix="/api/v1/donation-plan", tags=["donation"])


@router.get("", response_model=DonationPlanResponse)
def get_donation_plan(
    current_user: AuthenticatedUser = Depends(get_current_user),
    repo: HiblaRepository = Depends(get_repository),
) -> DonationPlanResponse:
    """Fetch the authenticated user's configured donation or selling plan."""
    return repo.get_donation_plan(current_user.id)


@router.put("", response_model=DonationPlanResponse)
def upsert_donation_plan(
    payload: DonationPlanUpsert,
    current_user: AuthenticatedUser = Depends(get_current_user),
    repo: HiblaRepository = Depends(get_repository),
) -> DonationPlanResponse:
    """Create or update the authenticated user's donation or selling plan."""
    return repo.upsert_donation_plan(current_user.id, payload)


@router.post("/assess", response_model=DonationAssessResponse)
def assess_donation_readiness(
    payload: DonationAssessRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    repo: HiblaRepository = Depends(get_repository),
) -> DonationAssessResponse:
    """Evaluate donation readiness, selling report, and longitudinal growth timing."""
    measurements = repo.list_measurements(current_user.id)
    current_length_cm = payload.current_length_cm
    if current_length_cm is None:
        if not measurements:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Provide current_length_cm or log at least one longitudinal length measurement first.",
            )
        current_length_cm = measurements[-1].length_cm

    growth_points = [
        GrowthPoint(
            visit_date=m.visit_date,
            length_cm=m.length_cm,
            trim_removed_cm=m.trim_removed_cm,
        )
        for m in measurements
    ]

    result = assess_donation_or_selling(
        mode=payload.mode,
        current_length_cm=current_length_cm,
        condition_notes=payload.condition_notes,
        organization=payload.organization,
        custom_target_length_inches=payload.target_length_inches,
        measurements=growth_points,
        planned_trim_cm_per_quarter=payload.planned_trim_cm_per_quarter,
        hair_texture=payload.hair_texture,
        hair_density_level=payload.hair_density_level,
    )

    if payload.save_plan:
        repo.upsert_donation_plan(
            current_user.id,
            DonationPlanUpsert(
                mode=result["mode"],
                organization=result["organization"],
                target_length_inches=result["target_length_inches"],
                is_eligible=result["is_eligible"],
                predicted_months_remaining=result["predicted_months_remaining"],
                consent_acknowledged=payload.consent_acknowledged,
            ),
        )

    return DonationAssessResponse(**result, plan_saved=payload.save_plan)
