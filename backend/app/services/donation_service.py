"""Module 2: Hair donation eligibility, selling report, and longitudinal growth timing predictor."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any, Literal

CM_PER_INCH = 2.54
DAYS_PER_MONTH = 30.4375
ASIAN_HAIR_PRIOR_CM_PER_MONTH = 1.30  # Published clinical range: 1.2 - 1.4 cm/month
MIN_OBSERVATION_DAYS_FOR_PERSONALIZATION = 14

DonationMode = Literal["donation", "selling", "none"]
DonationOrg = Literal["hair_for_hope_ph", "strand_up_for_cancer", "custom"]

DONATION_PROGRAMS: dict[str, dict[str, Any]] = {
    "hair_for_hope_ph": {
        "name": "Hair for Hope Philippines",
        "min_length_inches": 14.0,
        "bundles_per_wig": 9,
        "notes": "Requires 14+ inches of clean, dry, bundled hair; 9 quality-passed bundles make 1 wig.",
    },
    "strand_up_for_cancer": {
        "name": "Strand Up for Cancer",
        "min_length_inches": 10.0,
        "bundles_per_wig": None,
        "notes": "Requires 10+ inches of clean, dry hair meeting organization condition guidelines.",
    },
    "custom": {
        "name": "Custom Donation Program",
        "min_length_inches": 12.0,
        "bundles_per_wig": None,
        "notes": "Evaluates against user-specified minimum donation length.",
    },
}

DISQUALIFYING_CONDITION_TAGS = {"severe_split_ends", "scalp_concern"}
MINOR_CONDITION_TAGS = {"minor_split_ends", "dry"}


@dataclass(frozen=True)
class GrowthPoint:
    """Single longitudinal measurement observation."""

    visit_date: date
    length_cm: float
    trim_removed_cm: float = 0.0


@dataclass(frozen=True)
class GrowthRateEstimate:
    """Personalized or clinical-prior hair growth rate output."""

    rate_cm_per_month: float
    observed_rate_cm_per_month: float | None
    estimation_mode: Literal["clinical_prior", "personalized_empirical_bayes"]
    observation_days: int
    measurement_count: int


def estimate_growth_rate_cm_per_month(
    measurements: Sequence[GrowthPoint],
) -> GrowthRateEstimate:
    """Estimate personal hair growth rate (cm/month) accounting for intermediate trims.

    Falls back to the clinical Asian scalp prior (1.30 cm/month) when fewer than two
    measurements exist or when observations span less than 14 days.
    """
    ordered = sorted(measurements, key=lambda p: p.visit_date)
    count = len(ordered)
    if count < 2:
        return GrowthRateEstimate(
            rate_cm_per_month=ASIAN_HAIR_PRIOR_CM_PER_MONTH,
            observed_rate_cm_per_month=None,
            estimation_mode="clinical_prior",
            observation_days=0,
            measurement_count=count,
        )

    start_date = ordered[0].visit_date
    total_days = (ordered[-1].visit_date - start_date).days
    if total_days < MIN_OBSERVATION_DAYS_FOR_PERSONALIZATION:
        return GrowthRateEstimate(
            rate_cm_per_month=ASIAN_HAIR_PRIOR_CM_PER_MONTH,
            observed_rate_cm_per_month=None,
            estimation_mode="clinical_prior",
            observation_days=max(0, total_days),
            measurement_count=count,
        )

    # Reconstruct cumulative gross hair growth by adding back trims cut after baseline.
    months_x: list[float] = []
    gross_lengths_y: list[float] = []
    cumulative_trim_cm = 0.0

    for idx, point in enumerate(ordered):
        if idx > 0:
            cumulative_trim_cm += max(0.0, point.trim_removed_cm)
        months_x.append((point.visit_date - start_date).days / DAYS_PER_MONTH)
        gross_lengths_y.append(point.length_cm + cumulative_trim_cm)

    mean_x = sum(months_x) / count
    mean_y = sum(gross_lengths_y) / count
    denom = sum((x - mean_x) ** 2 for x in months_x)
    if denom <= 1e-9:
        return GrowthRateEstimate(
            rate_cm_per_month=ASIAN_HAIR_PRIOR_CM_PER_MONTH,
            observed_rate_cm_per_month=None,
            estimation_mode="clinical_prior",
            observation_days=total_days,
            measurement_count=count,
        )

    raw_slope = sum((x - mean_x) * (y - mean_y) for x, y in zip(months_x, gross_lengths_y)) / denom
    clamped_obs_rate = max(0.5, min(2.5, raw_slope))

    span_months = total_days / DAYS_PER_MONTH
    shrinkage_weight = min(0.85, span_months / (span_months + 2.0))
    blended_rate = (
        (1.0 - shrinkage_weight) * ASIAN_HAIR_PRIOR_CM_PER_MONTH
        + shrinkage_weight * clamped_obs_rate
    )

    return GrowthRateEstimate(
        rate_cm_per_month=round(blended_rate, 3),
        observed_rate_cm_per_month=round(clamped_obs_rate, 3),
        estimation_mode="personalized_empirical_bayes",
        observation_days=total_days,
        measurement_count=count,
    )


def _evaluate_condition_readiness(condition_notes: str) -> tuple[bool, str]:
    """Assess whether visible hair condition is ready for donation and return advice."""
    normalized = condition_notes.strip().lower()
    if normalized in DISQUALIFYING_CONDITION_TAGS or "severe_split" in normalized:
        return (
            False,
            "Address severe split ends or scalp concern first (recommended 2-4 cm maintenance trim "
            "and conditioning) before cutting a donation bundle.",
        )
    if normalized in MINOR_CONDITION_TAGS or "split" in normalized or "dry" in normalized:
        return (
            True,
            "Condition is acceptable with a light 0.5-1.5 cm dusting trim and regular hydration "
            "prior to final donation bundling.",
        )
    return (
        True,
        "Hair condition appears healthy; maintain gentle washing and avoid excessive heat styling.",
    )


def assess_donation_or_selling(
    *,
    mode: DonationMode,
    current_length_cm: float,
    condition_notes: str = "healthy",
    organization: DonationOrg | None = None,
    custom_target_length_inches: float | None = None,
    measurements: Sequence[GrowthPoint] = (),
    planned_trim_cm_per_quarter: float = 0.0,
    hair_texture: str | None = None,
    hair_density_level: str | None = None,
    reference_date: date | None = None,
) -> dict[str, Any]:
    """Run Module 2 donation eligibility, selling report, and months-remaining prediction."""
    ref_date = reference_date or date.today()
    current_length_inches = round(current_length_cm / CM_PER_INCH, 2)
    growth = estimate_growth_rate_cm_per_month(measurements)
    condition_ready, condition_guidance = _evaluate_condition_readiness(condition_notes)
    next_checkin_date = ref_date + timedelta(days=14)

    base_result: dict[str, Any] = {
        "mode": mode,
        "organization": organization,
        "program_name": None,
        "current_length_cm": round(current_length_cm, 2),
        "current_length_inches": current_length_inches,
        "target_length_inches": None,
        "length_eligible": False,
        "condition_ready": condition_ready,
        "is_eligible": False,
        "remaining_cm": None,
        "estimated_growth_rate_cm_per_month": growth.rate_cm_per_month,
        "observed_growth_rate_cm_per_month": growth.observed_rate_cm_per_month,
        "estimation_mode": growth.estimation_mode,
        "net_growth_rate_cm_per_month": growth.rate_cm_per_month,
        "predicted_months_remaining": None,
        "estimated_ready_date": None,
        "next_checkin_date": next_checkin_date,
        "bundles_per_wig": None,
        "wig_impact_note": None,
        "guidance_notes": [condition_guidance],
        "selling_report": None,
        "disclaimer": (
            "Eligibility and readiness timelines are initial software estimates; final acceptance "
            "remains subject to the partner organization's or buyer's physical inspection."
        ),
    }

    if mode == "none":
        base_result["guidance_notes"].append(
            f"Tracking baseline growth at ~{growth.rate_cm_per_month:.2f} cm/month; "
            "next check-in scheduled in 14 days."
        )
        return base_result

    if mode == "selling":
        normalized = condition_notes.strip().lower()
        if normalized in DISQUALIFYING_CONDITION_TAGS or "severe_split" in normalized:
            trim_rec = 3.0
            grade = "C (Needs End Trim / Conditioning First)"
        elif normalized == "minor_split_ends":
            trim_rec = 1.5
            grade = "B (Good / Light End Dusting Recommended)"
        elif normalized == "dry":
            trim_rec = 0.5
            grade = "B (Good / Hydrate Before Cut)"
        else:
            trim_rec = 0.0
            grade = "A (Healthy / Ready for Evaluation)"

        sellable_cm = max(0.0, current_length_cm - trim_rec)
        sellable_in = round(sellable_cm / CM_PER_INCH, 2)
        notes = [
            condition_guidance,
            (
                f"Estimated clean sellable length after {trim_rec:.1f} cm end prep: "
                f"{sellable_cm:.1f} cm ({sellable_in:.2f} in)."
            ),
            "Keep hair clean, dry, and neatly braided or banded before buyer measurement.",
        ]
        base_result["guidance_notes"] = notes
        base_result["selling_report"] = {
            "current_length_cm": round(current_length_cm, 2),
            "current_length_inches": current_length_inches,
            "recommended_trim_for_clean_ends_cm": trim_rec,
            "estimated_sellable_length_inches": sellable_in,
            "condition_grade": grade,
            "hair_texture": hair_texture,
            "hair_density_level": hair_density_level,
            "guidance_notes": notes,
        }
        return base_result

    # mode == "donation"
    org_key: DonationOrg = organization or "hair_for_hope_ph"
    program = DONATION_PROGRAMS[org_key]
    if org_key == "custom" and custom_target_length_inches is not None:
        target_inches = round(float(custom_target_length_inches), 2)
    else:
        target_inches = float(program["min_length_inches"])

    target_cm = target_inches * CM_PER_INCH
    length_eligible = current_length_inches >= target_inches
    is_eligible = length_eligible and condition_ready

    quarterly_trim_rate = max(0.0, planned_trim_cm_per_quarter) / 3.0
    net_rate = round(max(0.25, growth.rate_cm_per_month - quarterly_trim_rate), 3)

    remaining_cm = round(max(0.0, target_cm - current_length_cm), 2)
    if remaining_cm == 0.0:
        months_remaining = 0.0
        ready_date = ref_date
    else:
        months_remaining = round(remaining_cm / net_rate, 1)
        ready_date = ref_date + timedelta(days=int(round(months_remaining * DAYS_PER_MONTH)))

    bundles_per_wig = program["bundles_per_wig"]
    wig_impact_note = (
        f"1 quality-passed bundle contributes 1 of {bundles_per_wig} bundles needed to make 1 cancer wig."
        if bundles_per_wig is not None
        else program["notes"]
    )

    guidance = [condition_guidance]
    if is_eligible:
        guidance.append(
            f"Meets {program['name']} initial minimum ({target_inches:.1f} in). "
            "Schedule final dry measurement and clean bundling before submission."
        )
    elif length_eligible and not condition_ready:
        guidance.append(
            f"Length meets {target_inches:.1f} in, but visible condition needs attention before cutting."
        )
    else:
        guidance.append(
            f"Need ~{remaining_cm:.1f} cm ({max(0.0, target_inches - current_length_inches):.2f} in) "
            f"more; estimated ~{months_remaining:.1f} months at {net_rate:.2f} cm/month net growth."
        )

    base_result.update(
        {
            "organization": org_key,
            "program_name": program["name"],
            "target_length_inches": target_inches,
            "length_eligible": length_eligible,
            "is_eligible": is_eligible,
            "remaining_cm": remaining_cm,
            "net_growth_rate_cm_per_month": net_rate,
            "predicted_months_remaining": months_remaining,
            "estimated_ready_date": ready_date,
            "bundles_per_wig": bundles_per_wig,
            "wig_impact_note": wig_impact_note,
            "guidance_notes": guidance,
        }
    )
    return base_result
