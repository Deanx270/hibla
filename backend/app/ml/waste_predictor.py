"""Module 1: Hair clipping waste predictor (direct or residual regression + biophysical fallback)."""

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

from .waste_math import FEATURE_COLUMNS, mass_interval, physics_estimate_weight_g


class WastePredictor:
    """Predicts expected hair clipping weight (g) with optional personal visit calibration."""

    def __init__(self, model_path: str) -> None:
        self._configured_path = model_path
        self._loaded = False
        self._pipeline: Any = None
        self._residual = False
        self._quantile: float | None = None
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
            if not isinstance(bundle, dict):
                bundle = {"model": bundle}
            pipeline = bundle.get("model")
            mode = bundle.get("prediction_mode", "direct")
            if mode not in ("direct", "residual") or not callable(getattr(pipeline, "predict", None)):
                return
            quantile = bundle.get("conformal", {}).get("quantile")
            if quantile is not None and (not math.isfinite(quantile) or quantile < 0):
                return
            self._pipeline = pipeline
            self._residual = mode == "residual"
            self._quantile = quantile
            self._model_version = str(bundle.get("model_version", "trained-waste-model"))
        except Exception:
            # Missing or incompatible artifacts retain the deterministic fallback.
            return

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

        inputs = {
            "sex": sex,
            "hair_density_level": hair_density_level,
            "hair_texture": hair_texture,
            "cut_type": cut_type,
            "wet_or_dry": wet_or_dry,
            "pre_cut_length_cm": float(pre_cut_length_cm),
            "length_removed_cm": float(length_removed_cm),
        }
        base_weight = 0.0
        if self._pipeline is None or self._residual:
            base_weight = physics_estimate_weight_g(**inputs)
        if self._pipeline is not None:
            features = np.asarray([[inputs[key] for key in FEATURE_COLUMNS]], dtype=object)
            # A negative residual is valid. Only floor the reconstructed mass.
            base_weight = max(0.5, base_weight + float(self._pipeline.predict(features)[0]))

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
        lower, upper = mass_interval(final_weight, self._quantile)
        return {
            "predicted_weight_g": round(final_weight, 2),
            "expected_range_min_g": lower,
            "expected_range_max_g": upper,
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
