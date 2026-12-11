"""Module 4 concern-aware haircut recommendation ranking endpoints."""

from fastapi import APIRouter, Depends

from app.core.auth import AuthenticatedUser, get_current_user
from app.db.repository import HiblaRepository, get_repository
from app.db.schemas import (
    HaircutRecommendationItem,
    RecommendationRequest,
    RecommendationResponse,
)
from app.ml.waste_predictor import WastePredictor, get_waste_predictor
from app.services.recommender import rank_haircut_recommendations

router = APIRouter(prefix="/api/v1/recommendations", tags=["recommendations"])


@router.post("/rank", response_model=RecommendationResponse)
def rank_recommendations(
    payload: RecommendationRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    repo: HiblaRepository = Depends(get_repository),
    predictor: WastePredictor = Depends(get_waste_predictor),
) -> RecommendationResponse:
    """Generate concern-first ranked haircut recommendations with 3D templates and gram estimates."""
    sex = payload.sex
    if sex is None:
        profile = repo.get_profile(current_user.id)
        sex = profile.sex or "female"

    prior_visits = repo.list_visits(current_user.id)
    ranked = rank_haircut_recommendations(
        sex=sex,
        current_length_cm=payload.current_length_cm,
        hair_texture=payload.hair_texture,
        hair_density_level=payload.hair_density_level,
        face_shape=payload.face_shape,
        primary_concern=payload.primary_concern,
        length_preference=payload.length_preference,
        maintenance_preference=payload.maintenance_preference,
        donation_goal=payload.donation_goal,
        predictor=predictor,
        prior_visits=prior_visits,
        top_k=payload.top_k,
    )
    return RecommendationResponse(
        sex=sex,
        primary_concern=payload.primary_concern,
        donation_goal=payload.donation_goal,
        recommendations=[HaircutRecommendationItem(**item) for item in ranked],
    )
