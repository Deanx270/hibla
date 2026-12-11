"""Haircut visit and dry clipping weight logging endpoints."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, status

from app.core.auth import AuthenticatedUser, get_current_user
from app.db.repository import HiblaRepository, get_repository
from app.db.schemas import VisitActualWeightUpdate, VisitCreate, VisitResponse

router = APIRouter(prefix="/api/v1/visits", tags=["visits"])


@router.post("", response_model=VisitResponse, status_code=status.HTTP_201_CREATED)
def create_visit(
    payload: VisitCreate,
    current_user: AuthenticatedUser = Depends(get_current_user),
    repo: HiblaRepository = Depends(get_repository),
) -> VisitResponse:
    """Log a haircut visit with pre-cut features and optional expected/actual weights."""
    return repo.create_visit(current_user.id, payload)


@router.get("", response_model=list[VisitResponse])
def list_visits(
    limit: int = Query(default=100, ge=1, le=500),
    current_user: AuthenticatedUser = Depends(get_current_user),
    repo: HiblaRepository = Depends(get_repository),
) -> list[VisitResponse]:
    """List the authenticated user's haircut visits ordered newest-first."""
    return repo.list_visits(current_user.id, limit=limit)


@router.patch("/{visit_id}/actual-weight", response_model=VisitResponse)
def update_visit_actual_weight(
    visit_id: UUID,
    payload: VisitActualWeightUpdate,
    current_user: AuthenticatedUser = Depends(get_current_user),
    repo: HiblaRepository = Depends(get_repository),
) -> VisitResponse:
    """Record post-cut dry weighed hair clippings in grams for an existing visit."""
    return repo.update_visit_actual_weight(current_user.id, visit_id, payload)
