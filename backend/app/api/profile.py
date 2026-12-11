"""Authenticated user profile endpoints."""

from fastapi import APIRouter, Depends

from app.core.auth import AuthenticatedUser, get_current_user
from app.db.repository import HiblaRepository, get_repository
from app.db.schemas import ProfileResponse, ProfileUpdateRequest

router = APIRouter(prefix="/api/v1/profile", tags=["profile"])


@router.get("/me", response_model=ProfileResponse)
def get_my_profile(
    current_user: AuthenticatedUser = Depends(get_current_user),
    repo: HiblaRepository = Depends(get_repository),
) -> ProfileResponse:
    """Fetch (or provision) the authenticated user's profile."""
    return repo.get_profile(current_user.id)


@router.patch("/me", response_model=ProfileResponse)
def update_my_profile(
    payload: ProfileUpdateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    repo: HiblaRepository = Depends(get_repository),
) -> ProfileResponse:
    """Update the authenticated user's anonymized subject code or sex."""
    return repo.update_profile(current_user.id, payload)
