"""Module 1 ML prediction endpoints."""

from fastapi import APIRouter, Depends

from app.core.auth import AuthenticatedUser, get_current_user
from app.db.repository import HiblaRepository, get_repository
from app.db.schemas import WastePredictionRequest, WastePredictionResponse
from app.ml.waste_predictor import WastePredictor, get_waste_predictor

router = APIRouter(prefix="/api/v1/predictions", tags=["predictions"])


@router.post("/waste", response_model=WastePredictionResponse)
def predict_clipping_waste(
    payload: WastePredictionRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    repo: HiblaRepository = Depends(get_repository),
    predictor: WastePredictor = Depends(get_waste_predictor),
) -> WastePredictionResponse:
    """Predict expected dry hair clipping weight in grams for a planned haircut."""
    sex = payload.sex
    if sex is None:
        profile = repo.get_profile(current_user.id)
        sex = profile.sex or "female"

    prior_visits = repo.list_visits(current_user.id) if payload.use_history_calibration else []
    result = predictor.predict(
        sex=sex,
        pre_cut_length_cm=payload.pre_cut_length_cm,
        hair_density_level=payload.hair_density_level,
        hair_texture=payload.hair_texture,
        cut_type=payload.cut_type,
        length_removed_cm=payload.length_removed_cm,
        wet_or_dry=payload.wet_or_dry,
        prior_visits=prior_visits,
        use_history_calibration=payload.use_history_calibration,
    )
    return WastePredictionResponse(**result)
