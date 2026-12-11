"""Physics-grounded synthetic dataset generator for Module 1 hair clipping waste prediction.

Uses published trichology constants:
- Keratin density: ~1.32 g/cm^3 (range 1.30 - 1.35 g/cm^3)
- Asian hair shaft diameter: 70 - 100 micrometers (0.007 - 0.010 cm)
- Scalp follicle density: 150 - 180 hairs/cm^2
"""

from __future__ import annotations

import argparse
import csv
import math
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import numpy as np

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

# Effective (coverage_fraction, taper_factor) reflecting proportion of scalp follicles trimmed
# and average fraction of `length_removed_cm` clipped across the cut zone.
CUT_TYPE_PHYSICS: dict[str, tuple[float, float]] = {
    "trim": (0.62, 0.72),
    "layered": (0.72, 0.65),
    "bob": (0.82, 0.72),
    "fade": (0.58, 0.64),
    "taper": (0.50, 0.64),
    "full_cut": (0.90, 0.88),
}

SEX_CUT_CHOICES: dict[str, tuple[list[str], list[float]]] = {
    "male": (
        ["trim", "taper", "fade", "layered", "full_cut"],
        [0.24, 0.28, 0.28, 0.12, 0.08],
    ),
    "female": (
        ["trim", "layered", "bob", "full_cut"],
        [0.32, 0.34, 0.18, 0.16],
    ),
}

DENSITY_LEVELS = ["low", "medium", "high"]
DENSITY_PROBS = [0.22, 0.54, 0.24]

HAIR_TEXTURES = ["straight", "wavy", "curly", "kinky"]
TEXTURE_PROBS = [0.46, 0.34, 0.14, 0.06]

CSV_COLUMNS = [
    "record_id",
    "subject_id",
    "sex",
    "is_synthetic",
    "pre_cut_length_cm",
    "hair_density_level",
    "hair_texture",
    "cut_type",
    "length_removed_cm",
    "wet_or_dry",
    "predicted_weight_g",
    "actual_weight_g",
    "recorded_at",
]


def _sample_lengths(rng: np.random.Generator, sex: str, cut_type: str) -> tuple[float, float]:
    """Sample realistic pre-cut hair length and removed length in centimeters."""
    if sex == "male":
        if cut_type in {"fade", "taper"}:
            pre = float(rng.uniform(5.0, 18.0))
            max_rem = min(pre * 0.78, 10.0)
            rem = float(rng.uniform(1.5, max(2.0, max_rem)))
        elif cut_type == "trim":
            pre = float(rng.uniform(6.0, 22.0))
            rem = float(rng.uniform(1.0, min(pre * 0.55, 6.0)))
        elif cut_type == "layered":
            pre = float(rng.uniform(10.0, 28.0))
            rem = float(rng.uniform(2.5, min(pre * 0.65, 11.0)))
        else:  # full_cut
            pre = float(rng.uniform(14.0, 38.0))
            rem = float(rng.uniform(6.0, min(pre * 0.85, 28.0)))
    else:
        if cut_type == "trim":
            pre = float(rng.uniform(18.0, 65.0))
            rem = float(rng.uniform(1.5, min(pre * 0.25, 7.5)))
        elif cut_type == "layered":
            pre = float(rng.uniform(22.0, 68.0))
            rem = float(rng.uniform(4.0, min(pre * 0.45, 18.0)))
        elif cut_type == "bob":
            pre = float(rng.uniform(24.0, 55.0))
            rem = float(rng.uniform(7.0, min(pre * 0.62, 26.0)))
        else:  # full_cut (including donation-length chops)
            pre = float(rng.uniform(32.0, 75.0))
            rem = float(rng.uniform(14.0, min(pre * 0.78, 42.0)))

    return round(pre, 2), round(max(0.5, min(rem, pre - 0.5)), 2)


def generate_synthetic_waste_records(n: int = 800, seed: int = 42) -> list[dict[str, Any]]:
    """Generate `n` balanced male/female physics-grounded synthetic haircut waste records."""
    if n < 2:
        raise ValueError("n must be at least 2 to balance male and female samples.")

    rng = np.random.default_rng(seed)
    n_male = n // 2
    n_female = n - n_male
    sexes = ["male"] * n_male + ["female"] * n_female
    rng.shuffle(sexes)

    base_ts = datetime(2026, 1, 1, 9, 0, tzinfo=UTC)
    records: list[dict[str, Any]] = []

    for idx, sex in enumerate(sexes, start=1):
        cut_choices, cut_probs = SEX_CUT_CHOICES[sex]
        cut_type = str(rng.choice(cut_choices, p=cut_probs))
        density_level = str(rng.choice(DENSITY_LEVELS, p=DENSITY_PROBS))
        texture = str(rng.choice(HAIR_TEXTURES, p=TEXTURE_PROBS))
        wet_or_dry = "dry" if rng.random() < 0.92 else "air_dried_post_cut"

        pre_len_cm, removed_cm = _sample_lengths(rng, sex, cut_type)

        # Sample biophysical constants per virtual subject
        rho = float(np.clip(rng.normal(1.32, 0.015), 1.30, 1.35))
        diameter_um = float(
            np.clip(
                rng.uniform(70.0, 100.0) + TEXTURE_DIAMETER_BIAS_UM[texture],
                66.0,
                104.0,
            )
        )
        diameter_cm = diameter_um * 1e-4
        cross_section_cm2 = math.pi * (diameter_cm / 2.0) ** 2

        follicle_density = float(rng.uniform(150.0, 180.0))
        scalp_area_cm2 = float(rng.uniform(580.0, 640.0))
        if sex == "male":
            scalp_area_cm2 *= float(rng.uniform(0.95, 1.03))

        density_scale = DENSITY_MULTIPLIERS[density_level]
        cov_frac, taper_factor = CUT_TYPE_PHYSICS[cut_type]
        effective_hairs = follicle_density * scalp_area_cm2 * density_scale * cov_frac

        # Minor pre-cut length modulation (slightly fuller lower-bulk weight for very long cuts)
        length_bulk_factor = 1.0 + 0.002 * min(pre_len_cm, 50.0)
        ideal_mass_g = (
            rho * effective_hairs * cross_section_cm2 * (removed_cm * taper_factor) * length_bulk_factor
        )

        # Realistic measurement & cut-to-cut variance
        noisy_mass_g = ideal_mass_g * float(rng.normal(1.0, 0.06)) + float(rng.normal(0.0, 0.5))
        actual_weight_g = round(max(0.5, noisy_mass_g), 2)

        records.append(
            {
                "record_id": f"syn_{idx:04d}",
                "subject_id": f"syn_{sex[0]}_{idx:04d}",
                "sex": sex,
                "is_synthetic": True,
                "pre_cut_length_cm": pre_len_cm,
                "hair_density_level": density_level,
                "hair_texture": texture,
                "cut_type": cut_type,
                "length_removed_cm": removed_cm,
                "wet_or_dry": wet_or_dry,
                "predicted_weight_g": None,
                "actual_weight_g": actual_weight_g,
                "recorded_at": (base_ts + timedelta(hours=idx * 3)).isoformat(),
            }
        )

    return records


def write_synthetic_csv(records: list[dict[str, Any]], out_path: Path) -> None:
    """Write synthetic haircut waste records to CSV matching haircut_waste_schema.json."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=CSV_COLUMNS)
        writer.writeheader()
        for row in records:
            csv_row = dict(row)
            csv_row["is_synthetic"] = "true" if row["is_synthetic"] else "false"
            csv_row["predicted_weight_g"] = "" if row["predicted_weight_g"] is None else row["predicted_weight_g"]
            writer.writerow(csv_row)


def summarize_records(records: list[dict[str, Any]]) -> dict[str, dict[str, float]]:
    """Compute overall, male, and female weight summary statistics in grams."""
    summary: dict[str, dict[str, float]] = {}
    groups = {
        "overall": [r["actual_weight_g"] for r in records],
        "male": [r["actual_weight_g"] for r in records if r["sex"] == "male"],
        "female": [r["actual_weight_g"] for r in records if r["sex"] == "female"],
    }
    for name, weights in groups.items():
        arr = np.asarray(weights, dtype=float)
        summary[name] = {
            "count": int(arr.size),
            "mean_g": round(float(arr.mean()), 2),
            "median_g": round(float(np.median(arr)), 2),
            "min_g": round(float(arr.min()), 2),
            "max_g": round(float(arr.max()), 2),
        }
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate physics-grounded synthetic hair waste CSV.")
    parser.add_argument(
        "--out",
        type=Path,
        default=Path("data/raw/synthetic_waste_dataset.csv"),
        help="Output CSV path (default: data/raw/synthetic_waste_dataset.csv).",
    )
    parser.add_argument("--n", type=int, default=800, help="Number of records to generate.")
    parser.add_argument("--seed", type=int, default=42, help="Random seed.")
    args = parser.parse_args()

    records = generate_synthetic_waste_records(n=args.n, seed=args.seed)
    write_synthetic_csv(records, args.out)
    stats = summarize_records(records)
    print(f"Wrote {len(records)} synthetic records to {args.out}")
    for group_name, group_stats in stats.items():
        print(
            f"  {group_name:7s} | n={group_stats['count']:3d} | "
            f"mean={group_stats['mean_g']:6.2f}g | median={group_stats['median_g']:6.2f}g | "
            f"range=[{group_stats['min_g']:.2f}g, {group_stats['max_g']:.2f}g]"
        )


if __name__ == "__main__":
    main()
