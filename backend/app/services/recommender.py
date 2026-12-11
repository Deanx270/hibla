"""Module 4: Concern-aware haircut recommendation ranker mapped to modular 3D templates."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any, Literal

from app.db.schemas import VisitResponse
from app.ml.waste_predictor import WastePredictor

SexType = Literal["male", "female"]
FaceShape = Literal["Oval", "Round", "Square", "Heart", "Oblong"]
HairTexture = Literal["straight", "wavy", "curly", "kinky"]
DensityLevel = Literal["low", "medium", "high"]
PrimaryConcern = Literal["healthy", "dry", "minor_split_ends", "severe_split_ends", "scalp_concern"]
LengthPreference = Literal["preserve", "moderate", "short_reset"]
MaintenancePreference = Literal["low", "medium", "high"]
DonationGoal = Literal["none", "growing_to_donate", "ready_to_donate", "selling"]

WEIGHT_CONCERN = 0.40
WEIGHT_FACE_TEXTURE = 0.25
WEIGHT_MAINTENANCE_PREF = 0.20
WEIGHT_DONATION = 0.15


@dataclass(frozen=True)
class HaircutTemplate:
    """Curated modular 3D haircut template linked to physical cut attributes."""

    template_id: str
    name: str
    sex: SexType
    cut_type: Literal["trim", "layered", "bob", "fade", "taper", "full_cut"]
    target_removal_cm: float
    min_pre_length_cm: float
    damage_clearance: float
    maintenance_level: MaintenancePreference
    preserves_length: bool
    best_faces: frozenset[str]
    best_textures: frozenset[str]
    is_donation_cut: bool = False
    maintenance_note: str = ""

    @property
    def glb_asset_path(self) -> str:
        return f"/models/haircuts/{self.template_id}.glb"


HAIRCUT_CATALOG: tuple[HaircutTemplate, ...] = (
    # Female modular templates
    HaircutTemplate(
        template_id="medium_blunt_reset",
        name="Medium-Length Blunt Reset",
        sex="female",
        cut_type="bob",
        target_removal_cm=11.0,
        min_pre_length_cm=22.0,
        damage_clearance=0.92,
        maintenance_level="low",
        preserves_length=False,
        best_faces=frozenset({"Oval", "Round", "Square", "Heart", "Oblong"}),
        best_textures=frozenset({"straight", "wavy"}),
        maintenance_note="Clears frayed tips cleanly and keeps a simple, low-upkeep perimeter.",
    ),
    HaircutTemplate(
        template_id="long_layered_trim",
        name="Long Layered Trim",
        sex="female",
        cut_type="layered",
        target_removal_cm=6.5,
        min_pre_length_cm=24.0,
        damage_clearance=0.72,
        maintenance_level="medium",
        preserves_length=True,
        best_faces=frozenset({"Oval", "Round", "Square", "Heart"}),
        best_textures=frozenset({"straight", "wavy", "curly"}),
        maintenance_note="Removes damaged outer layers while retaining overall length; trim every 8-10 weeks.",
    ),
    HaircutTemplate(
        template_id="long_minimal_trim",
        name="Long Cut With Minimal Trim",
        sex="female",
        cut_type="trim",
        target_removal_cm=2.0,
        min_pre_length_cm=20.0,
        damage_clearance=0.35,
        maintenance_level="low",
        preserves_length=True,
        best_faces=frozenset({"Oval", "Heart", "Oblong"}),
        best_textures=frozenset({"straight", "wavy", "curly", "kinky"}),
        maintenance_note="Preserves maximum length for growth goals while dusting light ends.",
    ),
    HaircutTemplate(
        template_id="shoulder_lob_textured",
        name="Textured Shoulder-Length Lob",
        sex="female",
        cut_type="bob",
        target_removal_cm=9.5,
        min_pre_length_cm=20.0,
        damage_clearance=0.86,
        maintenance_level="medium",
        preserves_length=False,
        best_faces=frozenset({"Oval", "Round", "Heart", "Square"}),
        best_textures=frozenset({"wavy", "curly", "straight"}),
        maintenance_note="Balances weight removal and styling versatility with regular end conditioning.",
    ),
    HaircutTemplate(
        template_id="donation_chop_bob",
        name="Donation-Length Reset Bob",
        sex="female",
        cut_type="full_cut",
        target_removal_cm=28.0,
        min_pre_length_cm=34.0,
        damage_clearance=0.98,
        maintenance_level="low",
        preserves_length=False,
        best_faces=frozenset({"Oval", "Heart", "Square", "Oblong"}),
        best_textures=frozenset({"straight", "wavy", "curly", "kinky"}),
        is_donation_cut=True,
        maintenance_note="Harvests a full 10-14+ inch donation bundle while leaving a clean, healthy reset cut.",
    ),
    # Male modular templates
    HaircutTemplate(
        template_id="clean_low_taper",
        name="Clean Low Taper",
        sex="male",
        cut_type="taper",
        target_removal_cm=3.0,
        min_pre_length_cm=6.0,
        damage_clearance=0.68,
        maintenance_level="low",
        preserves_length=True,
        best_faces=frozenset({"Oval", "Round", "Square", "Heart", "Oblong"}),
        best_textures=frozenset({"straight", "wavy", "curly", "kinky"}),
        maintenance_note="Keeps crown length neat while tidying neckline and sideburns with low upkeep.",
    ),
    HaircutTemplate(
        template_id="textured_crop_fade",
        name="Textured Crop Fade",
        sex="male",
        cut_type="fade",
        target_removal_cm=5.0,
        min_pre_length_cm=7.0,
        damage_clearance=0.85,
        maintenance_level="medium",
        preserves_length=False,
        best_faces=frozenset({"Oval", "Round", "Square", "Heart"}),
        best_textures=frozenset({"straight", "wavy", "curly"}),
        maintenance_note="Removes damaged bulk around sides and ends; refresh fade every 3-4 weeks.",
    ),
    HaircutTemplate(
        template_id="medium_layered_flow",
        name="Medium Layered Flow Trim",
        sex="male",
        cut_type="layered",
        target_removal_cm=4.5,
        min_pre_length_cm=14.0,
        damage_clearance=0.74,
        maintenance_level="medium",
        preserves_length=True,
        best_faces=frozenset({"Oval", "Oblong", "Square", "Heart"}),
        best_textures=frozenset({"straight", "wavy"}),
        maintenance_note="Balances medium-length movement while clearing dry, uneven tips.",
    ),
    HaircutTemplate(
        template_id="classic_scissor_trim",
        name="Classic Scissor Maintenance Trim",
        sex="male",
        cut_type="trim",
        target_removal_cm=2.0,
        min_pre_length_cm=6.0,
        damage_clearance=0.45,
        maintenance_level="low",
        preserves_length=True,
        best_faces=frozenset({"Oval", "Heart", "Oblong", "Square"}),
        best_textures=frozenset({"straight", "wavy", "curly", "kinky"}),
        maintenance_note="Light scissor tidy preserving overall length for growing-out plans.",
    ),
    HaircutTemplate(
        template_id="buzz_reset_cut",
        name="Short Reset Buzz / Crop",
        sex="male",
        cut_type="full_cut",
        target_removal_cm=10.0,
        min_pre_length_cm=12.0,
        damage_clearance=0.96,
        maintenance_level="low",
        preserves_length=False,
        best_faces=frozenset({"Oval", "Square", "Round"}),
        best_textures=frozenset({"straight", "wavy", "curly", "kinky"}),
        maintenance_note="Complete damaged-tip and scalp-breathability reset with minimal daily styling.",
    ),
)


def _score_concern_resolution(
    template: HaircutTemplate,
    primary_concern: PrimaryConcern,
    donation_goal: DonationGoal,
) -> float:
    if primary_concern == "severe_split_ends":
        return template.damage_clearance
    if primary_concern in {"minor_split_ends", "dry"}:
        if donation_goal == "growing_to_donate":
            return 0.60 if template.preserves_length else 0.70 * template.damage_clearance
        return round(0.75 * template.damage_clearance + 0.25 * (1.0 if template.preserves_length else 0.70), 4)
    if primary_concern == "scalp_concern":
        return round(0.65 * template.damage_clearance + (0.35 if template.maintenance_level == "low" else 0.15), 4)

    # primary_concern == "healthy"
    if donation_goal == "ready_to_donate" and template.is_donation_cut:
        return 0.90
    if template.preserves_length and not template.is_donation_cut:
        return 0.96
    return 0.65 if not template.is_donation_cut else 0.30


def _score_face_and_texture(
    template: HaircutTemplate,
    face_shape: str,
    hair_texture: HairTexture,
) -> float:
    face_score = 1.0 if face_shape in template.best_faces else 0.60
    tex_score = 1.0 if hair_texture in template.best_textures else 0.65
    return round(0.55 * face_score + 0.45 * tex_score, 4)


def _score_maintenance_and_preference(
    template: HaircutTemplate,
    current_length_cm: float,
    length_preference: LengthPreference,
    maintenance_preference: MaintenancePreference,
    donation_goal: DonationGoal,
) -> float:
    if donation_goal == "ready_to_donate" and template.is_donation_cut:
        pref_score = 0.95
    elif length_preference == "preserve":
        pref_score = 1.0 if template.preserves_length else (0.35 if template.is_donation_cut else 0.55)
    elif length_preference == "moderate":
        pref_score = 0.35 if template.is_donation_cut else (0.95 if not template.preserves_length else 0.85)
    else:  # short_reset
        pref_score = 1.0 if not template.preserves_length else 0.50

    if maintenance_preference == template.maintenance_level:
        maint_score = 1.0
    elif maintenance_preference == "low" and template.maintenance_level == "medium":
        maint_score = 0.70
    else:
        maint_score = 0.82

    length_penalty = 0.15 if current_length_cm < template.min_pre_length_cm else 0.0
    return round(max(0.0, 0.60 * pref_score + 0.40 * maint_score - length_penalty), 4)


def _score_donation_alignment(
    template: HaircutTemplate,
    current_length_cm: float,
    estimated_removal_cm: float,
    donation_goal: DonationGoal,
) -> float:
    if donation_goal == "growing_to_donate":
        if estimated_removal_cm <= 3.0:
            return 1.0
        if estimated_removal_cm <= 7.0:
            return 0.58
        return 0.05

    if donation_goal == "ready_to_donate":
        if template.is_donation_cut and current_length_cm >= 25.4:
            return 1.0
        return 0.45 if template.preserves_length else 0.30

    if donation_goal == "selling":
        if template.preserves_length and estimated_removal_cm <= 6.5:
            return 0.92
        return 0.55

    # donation_goal == "none"
    return 0.30 if template.is_donation_cut else 0.85


def _build_reason(
    template: HaircutTemplate,
    primary_concern: PrimaryConcern,
    donation_goal: DonationGoal,
    estimated_removal_cm: float,
) -> str:
    if donation_goal == "ready_to_donate" and template.is_donation_cut:
        return (
            f"Maximizes usable donation length (~{estimated_removal_cm:.1f} cm bundle) "
            "while leaving a clean, low-upkeep shape."
        )
    if donation_goal == "growing_to_donate" and template.preserves_length:
        return (
            f"Removes only ~{estimated_removal_cm:.1f} cm to maintain healthy tips without "
            "setting back your donation timeline."
        )
    if primary_concern in {"severe_split_ends", "minor_split_ends", "dry"}:
        if template.damage_clearance >= 0.85:
            return (
                f"Removes a high proportion of damaged ends (~{estimated_removal_cm:.1f} cm) "
                "and supports easy ongoing maintenance."
            )
        if template.preserves_length and template.damage_clearance >= 0.70:
            return (
                "Clears uneven damaged layers while retaining overall silhouette length."
            )
        return "Retains current length, though removes fewer visibly damaged ends."
    if primary_concern == "scalp_concern":
        return "Improves airflow and reduces heavy end buildup for easier scalp care."
    return "Complements your hair profile and face shape while supporting healthy routine upkeep."


def rank_haircut_recommendations(
    *,
    sex: SexType,
    current_length_cm: float,
    hair_texture: HairTexture,
    hair_density_level: DensityLevel,
    face_shape: str = "Oval",
    primary_concern: PrimaryConcern = "healthy",
    length_preference: LengthPreference = "moderate",
    maintenance_preference: MaintenancePreference = "low",
    donation_goal: DonationGoal = "none",
    predictor: WastePredictor,
    prior_visits: Sequence[VisitResponse] = (),
    top_k: int = 5,
) -> list[dict[str, Any]]:
    """Score and rank modular 3D haircut templates with predicted clipping weights."""
    candidates = [t for t in HAIRCUT_CATALOG if t.sex == sex]
    scored_items: list[dict[str, Any]] = []

    for template in candidates:
        removal_cm = round(
            max(0.5, min(template.target_removal_cm, current_length_cm * 0.80)),
            2,
        )
        concern_s = _score_concern_resolution(template, primary_concern, donation_goal)
        face_tex_s = _score_face_and_texture(template, face_shape, hair_texture)
        maint_pref_s = _score_maintenance_and_preference(
            template,
            current_length_cm,
            length_preference,
            maintenance_preference,
            donation_goal,
        )
        donation_s = _score_donation_alignment(
            template,
            current_length_cm,
            removal_cm,
            donation_goal,
        )

        total_score = round(
            WEIGHT_CONCERN * concern_s
            + WEIGHT_FACE_TEXTURE * face_tex_s
            + WEIGHT_MAINTENANCE_PREF * maint_pref_s
            + WEIGHT_DONATION * donation_s,
            4,
        )

        waste_pred = predictor.predict(
            sex=sex,
            pre_cut_length_cm=max(1.0, current_length_cm),
            hair_density_level=hair_density_level,
            hair_texture=hair_texture,
            cut_type=template.cut_type,
            length_removed_cm=removal_cm,
            wet_or_dry="dry",
            prior_visits=prior_visits,
            use_history_calibration=True,
        )

        scored_items.append(
            {
                "template_id": template.template_id,
                "glb_asset_path": template.glb_asset_path,
                "name": template.name,
                "cut_type": template.cut_type,
                "estimated_removal_cm": removal_cm,
                "estimated_clipping_weight_g": waste_pred["predicted_weight_g"],
                "total_score": total_score,
                "score_breakdown": {
                    "concern_resolution": concern_s,
                    "face_and_texture": face_tex_s,
                    "maintenance_and_preference": maint_pref_s,
                    "donation_alignment": donation_s,
                },
                "reason": _build_reason(template, primary_concern, donation_goal, removal_cm),
                "maintenance_note": template.maintenance_note,
            }
        )

    scored_items.sort(key=lambda item: item["total_score"], reverse=True)
    top_items = scored_items[: max(1, min(top_k, len(scored_items)))]
    for idx, item in enumerate(top_items, start=1):
        item["rank"] = idx
    return top_items
