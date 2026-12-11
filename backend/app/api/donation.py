"""Optional hair donation and selling plan endpoints."""

from fastapi import APIRouter, Depends

from app.core.auth import AuthenticatedUser, get_current_user
from app.db.repository import HiblaRepository, get_repository
from app.db.schemas import DonationPlanResponse, DonationPlanUpsert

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
