"""Module 1: Hair clipping waste predictor (trained RF/XGBoost + biophysical fallback)."""

from __future__ import annotations

import math
from collections.abc import Sequence
from functools import lru_cache
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from fastapi import Depends

from app.core.config import Settings, get_settings
from app.db.schemas import VisitResponse

KERATIN_DENSITY_G_PER_CM3 = 1.32
MEDIAN_ASIAN_DIAMETER_UM = 85.0
MEDIAN_FOLLICLE_DENSITY_PER_CM2 = 165.0
BASE_SCALP_AREA_CM2 = 610.0

DENSITY_MULTIPLIERS: dict[str, float] = {
    "low": 0.78,
    "medium": 1.00,
    "high": 1.22,
}

TEXTURE_DIAMETER_BIAS_UM: dict[str, float] = {
    "straight": 2.5,
    "wavy": 0.0,
    "curly": -2.0,
    "kinky": -4.0,
}

CUT_TYPE_PHYSICS: dict[str, tuple[float, float]] = {
    "trim": (0.62, 0.72),
    "layered": (0.72, 0.65),
    "bob": (0.82, 0.72),
    "fade": (0.58, 0.64),
    "taper": (0.50, 0.64),
    "full_cut": (0.90, 0.88),
}


def physics_estimate_weight_g(
    *,
    sex: str,
    pre_cut_length_cm: float,
    hair_density_level: str,
    hair_texture: str,
    cut_type: str,
    length_removed_cm: float,
    wet_or_dry: str = "dry",
) -> float:
    """Deterministic trichology-based fallback weight estimate in dry grams."""
    _ = wet_or_dry  # All logged weights normalize to dry hair mass.
    diameter_um = MEDIAN_ASIAN_DIAMETER_UM + TEXTURE_DIAMETER_BIAS_UM.get(hair_texture, 0.0)
    diameter_cm = diameter_um * 1e-4
    cross_section_cm2 = math.pi * (diameter_cm / 2.0) ** 2

    scalp_area_cm2 = BASE_SCALP_AREA_CM2 * (0.99 if sex == "male" else 1.0)
    density_scale = DENSITY_MULTIPLIERS.get(hair_density_level, 1.0)
    cov_frac, taper_factor = CUT_TYPE_PHYSICS.get(cut_type, (0.65, 0.70))

    effective_hairs = MEDIAN_FOLLICLE_DENSITY_PER_CM2 * scalp_area_cm2 * density_scale * cov_frac
    length_bulk_factor = 1.0 + 0.002 * min(pre_cut_length_cm, 50.0)
    mass_g = (
        KERATIN_DENSITY_G_PER_CM3
        * effective_hairs
        * cross_section_cm2
        * (length_removed_cm * taper_factor)
        * length_bulk_factor
    )
    return round(max(0.5, mass_g), 2)


class WastePredictor:
    """Predicts expected hair clipping weight (g) with optional personal visit calibration."""

    def __init__(self, model_path: str) -> None:
        self._configured_path = model_path
        self._loaded = False
        self._pipeline: Any = None
        self._model_version = "physics-fallback-v1"

    def _resolve_model_path(self) -> Path | None:
        candidate = Path(self._configured_path)
        if candidate.is_file():
            return candidate
        if not candidate.is_absolute() and self._configured_path == "../ml/artifacts/waste_model.joblib":
            repo_candidate = Path(__file__).resolve().parents[3] / "ml" / "artifacts" / "waste_model.joblib"
            if repo_candidate.is_file():
                return repo_candidate
        return None

    def _ensure_loaded(self) -> None:
        if self._loaded:
            return
        self._loaded = True
        resolved = self._resolve_model_path()
        if resolved is None:
            return
        try:
            bundle = joblib.load(resolved)
            pipeline = bundle.get("model") if isinstance(bundle, dict) else bundle
            if pipeline is not None and hasattr(pipeline, "predict"):
                self._pipeline = pipeline
                self._model_version = str(bundle.get("model_version", "trained-waste-model"))
        except Exception:
            self._pipeline = None
            self._model_version = "physics-fallback-v1"

    def predict(
        self,
        *,
        sex: str,
        pre_cut_length_cm: float,
        hair_density_level: str,
        hair_texture: str,
        cut_type: str,
        length_removed_cm: float,
        wet_or_dry: str = "dry",
        prior_visits: Sequence[VisitResponse] = (),
        use_history_calibration: bool = True,
    ) -> dict[str, Any]:
        """Predict clipping mass in grams and compute expected range and calibration metadata."""
        self._ensure_loaded()

        if self._pipeline is not None:
            features = np.asarray(
                [
                    [
                        sex,
                        hair_density_level,
                        hair_texture,
                        cut_type,
                        wet_or_dry,
                        float(pre_cut_length_cm),
                        float(length_removed_cm),
                    ]
                ],
                dtype=object,
            )
            base_weight = max(0.5, float(self._pipeline.predict(features)[0]))
        else:
            base_weight = physics_estimate_weight_g(
                sex=sex,
                pre_cut_length_cm=pre_cut_length_cm,
                hair_density_level=hair_density_level,
                hair_texture=hair_texture,
                cut_type=cut_type,
                length_removed_cm=length_removed_cm,
                wet_or_dry=wet_or_dry,
            )

        ratios = [
            float(v.actual_weight_g) / float(v.predicted_weight_g)
            for v in prior_visits
            if (
                not v.is_synthetic
                and v.predicted_weight_g is not None
                and v.predicted_weight_g > 0
                and v.actual_weight_g is not None
                and v.actual_weight_g > 0
            )
        ]

        history_calibrated = False
        calibration_factor = 1.0
        if use_history_calibration and len(ratios) >= 2:
            raw_factor = float(np.median(ratios))
            calibration_factor = float(np.clip(raw_factor, 0.75, 1.35))
            history_calibrated = True

        final_weight = max(0.5, base_weight * calibration_factor)
        return {
            "predicted_weight_g": round(final_weight, 2),
            "expected_range_min_g": round(max(0.5, final_weight * 0.85), 2),
            "expected_range_max_g": round(max(0.5, final_weight * 1.15), 2),
            "model_version": self._model_version,
            "history_calibrated": history_calibrated,
            "history_sample_count": len(ratios),
            "calibration_factor": round(calibration_factor, 3),
        }


@lru_cache(maxsize=4)
def _get_cached_predictor(model_path: str) -> WastePredictor:
    return WastePredictor(model_path=model_path)


def get_waste_predictor(settings: Settings = Depends(get_settings)) -> WastePredictor:
    """FastAPI dependency returning a cached WastePredictor instance."""
    return _get_cached_predictor(settings.waste_model_path)
