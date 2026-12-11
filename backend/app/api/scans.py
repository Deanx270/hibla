"""Hair scan creation and retrieval endpoints."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, status

from app.core.auth import AuthenticatedUser, get_current_user
from app.db.repository import HiblaRepository, get_repository
from app.db.schemas import HairScanCreate, HairScanResponse

router = APIRouter(prefix="/api/v1/scans", tags=["scans"])


@router.post("", response_model=HairScanResponse, status_code=status.HTTP_201_CREATED)
def create_scan(
    payload: HairScanCreate,
    current_user: AuthenticatedUser = Depends(get_current_user),
    repo: HiblaRepository = Depends(get_repository),
) -> HairScanResponse:
    """Store a 4-angle hair scan record and client-extracted vision attributes."""
    return repo.create_scan(current_user.id, payload)


@router.get("", response_model=list[HairScanResponse])
def list_scans(
    limit: int = Query(default=50, ge=1, le=200),
    current_user: AuthenticatedUser = Depends(get_current_user),
    repo: HiblaRepository = Depends(get_repository),
) -> list[HairScanResponse]:
    """List the authenticated user's hair scans ordered newest-first."""
    return repo.list_scans(current_user.id, limit=limit)


@router.get("/{scan_id}", response_model=HairScanResponse)
def get_scan(
    scan_id: UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    repo: HiblaRepository = Depends(get_repository),
) -> HairScanResponse:
    """Fetch a single hair scan belonging to the authenticated user."""
    return repo.get_scan(current_user.id, scan_id)
