"""Haircut visit and dry clipping weight logging endpoints."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, status

from app.core.auth import AuthenticatedUser, get_current_user
from app.db.repository import HiblaRepository, get_repository
from app.db.schemas import VisitActualWeightUpdate, VisitCreate, VisitResponse
from app.ml.waste_predictor import WastePredictor, get_waste_predictor

router = APIRouter(prefix="/api/v1/visits", tags=["visits"])


@router.post("", response_model=VisitResponse, status_code=status.HTTP_201_CREATED)
def create_visit(
    payload: VisitCreate,
    current_user: AuthenticatedUser = Depends(get_current_user),
    repo: HiblaRepository = Depends(get_repository),
    predictor: WastePredictor = Depends(get_waste_predictor),
) -> VisitResponse:
    """Log a haircut visit, auto-predicting expected clipping weight if omitted."""
    if payload.predicted_weight_g is None:
        profile = repo.get_profile(current_user.id)
        prior_visits = repo.list_visits(current_user.id)
        prediction = predictor.predict(
            sex=profile.sex or "female",
            pre_cut_length_cm=payload.pre_cut_length_cm,
            hair_density_level=payload.hair_density_level,
            hair_texture=payload.hair_texture,
            cut_type=payload.chosen_cut_type,
            length_removed_cm=payload.length_removed_cm,
            wet_or_dry=payload.wet_or_dry,
            prior_visits=prior_visits,
            use_history_calibration=True,
        )
        payload = payload.model_copy(update={"predicted_weight_g": prediction["predicted_weight_g"]})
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
