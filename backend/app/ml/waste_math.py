"""Shared feature order, physics baseline and mass intervals for training and serving."""

import math

CATEGORICAL_FEATURES = [
    "sex",
    "hair_density_level",
    "hair_texture",
    "cut_type",
    "wet_or_dry",
]
NUMERIC_FEATURES = [
    "pre_cut_length_cm",
    "length_removed_cm",
]
FEATURE_COLUMNS = CATEGORICAL_FEATURES + NUMERIC_FEATURES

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


def mass_interval(prediction: float, quantile: float | None) -> tuple[float, float]:
    """Round conformal endpoints outward. Only uncalibrated legacy models use the old range."""
    if quantile is None:
        return round(max(0.5, prediction * 0.85), 2), round(prediction * 1.15, 2)
    radius = prediction * quantile
    return (
        math.floor(max(0.0, prediction - radius) * 100) / 100,
        math.ceil((prediction + radius) * 100) / 100,
    )
