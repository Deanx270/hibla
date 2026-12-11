"""Longitudinal hair length measurement logging endpoints."""

from fastapi import APIRouter, Depends, Query, status

from app.core.auth import AuthenticatedUser, get_current_user
from app.db.repository import HiblaRepository, get_repository
from app.db.schemas import LengthMeasurementCreate, LengthMeasurementResponse

router = APIRouter(prefix="/api/v1/measurements", tags=["measurements"])


@router.post("", response_model=LengthMeasurementResponse, status_code=status.HTTP_201_CREATED)
def create_measurement(
    payload: LengthMeasurementCreate,
    current_user: AuthenticatedUser = Depends(get_current_user),
    repo: HiblaRepository = Depends(get_repository),
) -> LengthMeasurementResponse:
    """Record a biweekly or visit hair length measurement."""
    return repo.create_measurement(current_user.id, payload)


@router.get("", response_model=list[LengthMeasurementResponse])
def list_measurements(
    limit: int = Query(default=100, ge=1, le=500),
    current_user: AuthenticatedUser = Depends(get_current_user),
    repo: HiblaRepository = Depends(get_repository),
) -> list[LengthMeasurementResponse]:
    """List the authenticated user's hair length measurements chronologically."""
    return repo.list_measurements(current_user.id, limit=limit)
