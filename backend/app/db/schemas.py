"""Pydantic v2 request and response schemas matching Supabase PostgreSQL tables."""

from datetime import date, datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

CalibrationMethod = Literal["tape_measure", "reference_card", "both"]
SexType = Literal["male", "female"]
DensityLevel = Literal["low", "medium", "high"]
VisitNotes = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
FaceShape = Literal["Oval", "Round", "Square", "Heart", "Oblong"]
HairTexture = Literal["straight", "wavy", "curly", "kinky"]
CutType = Literal["trim", "layered", "bob", "fade", "taper", "full_cut"]
WetOrDry = Literal["dry", "air_dried_post_cut"]
DonationMode = Literal["donation", "selling", "none"]
DonationOrg = Literal["hair_for_hope_ph", "strand_up_for_cancer", "custom"]
ScanAngle = Literal["front", "back", "left", "right", "closeup_ends", "scan_glb"]
AllowedExtension = Literal["jpg", "jpeg", "png", "webp", "glb"]


class HealthResponse(BaseModel):
    """Lightweight liveness check response."""

    status: str = "ok"
    environment: str


class DbHealthResponse(BaseModel):
    """Authenticated database keep-alive response."""

    status: str = "ok"
    database: str = "reachable"


class ProfileResponse(BaseModel):
    """User profile payload."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    anonymized_code: str | None = None
    sex: SexType | None = None
    created_at: datetime


def _strip_text(value: Any) -> Any:
    """Strip surrounding whitespace so blank strings trigger min_length validation."""
    return value.strip() if isinstance(value, str) else value


class ProfileUpdateRequest(BaseModel):
    """Editable fields on the authenticated user's profile."""

    anonymized_code: str | None = Field(
        default=None, min_length=2, max_length=64, pattern=r"^[A-Za-z0-9_-]+$"
    )
    sex: SexType | None = None

    @field_validator("anonymized_code", mode="before")
    @classmethod
    def strip_anonymized_code(cls, value: Any) -> Any:
        return _strip_text(value)


class SignedUploadUrlRequest(BaseModel):
    """Request to mint a short-lived signed upload URL in private storage."""

    scan_id: UUID
    angle: ScanAngle
    file_extension: AllowedExtension


class SignedUploadUrlResponse(BaseModel):
    """Signed upload URL details returned to the authenticated client."""

    object_path: str
    signed_url: str
    token: str


class SignedDownloadUrlRequest(BaseModel):
    """Request to mint a short-lived signed download URL for an owned storage object."""

    object_path: str = Field(..., min_length=3, max_length=512)
    expires_in: int = Field(default=300, ge=60, le=3600)


class SignedDownloadUrlResponse(BaseModel):
    """Signed download URL response."""

    object_path: str
    signed_url: str
    expires_in: int


class HairScanCreate(BaseModel):
    """Payload to persist a multi-angle scan record and client-extracted vision metadata."""

    id: UUID | None = None
    image_paths_json: dict[str, str] = Field(default_factory=dict)
    scan_glb_path: str | None = Field(default=None, max_length=512)
    detected_face_shape: FaceShape | None = None
    detected_hair_type: HairTexture | None = None
    detected_hair_color_hex: str | None = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")
    concern_scores_json: dict[str, float] = Field(default_factory=dict)
    calibration_method: CalibrationMethod | None = None
    measured_length_cm: float | None = Field(
        default=None, ge=0.5, le=150.0, allow_inf_nan=False
    )

    @field_validator("detected_hair_type", mode="before")
    @classmethod
    def normalize_hair_type(cls, value: Any) -> Any:
        return value.strip().lower() if isinstance(value, str) else value


class HairScanResponse(BaseModel):
    """Stored hair scan record."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    image_paths_json: dict[str, str]
    scan_glb_path: str | None = None
    detected_face_shape: str | None = None
    detected_hair_type: str | None = None
    detected_hair_color_hex: str | None = None
    concern_scores_json: dict[str, float]
    calibration_method: CalibrationMethod | None = None
    measured_length_cm: float | None = None
    created_at: datetime


class LengthMeasurementCreate(BaseModel):
    """Payload for logging a longitudinal hair length measurement."""

    scan_id: UUID | None = None
    visit_date: date
    length_cm: float = Field(..., ge=0.5, le=150.0, allow_inf_nan=False)
    length_inches: float | None = Field(default=None, ge=0.2, le=60.0, allow_inf_nan=False)
    calibration_method: CalibrationMethod
    condition_notes: str = Field(default="healthy", min_length=1, max_length=255)
    trim_removed_cm: float = Field(default=0.0, ge=0.0, le=120.0, allow_inf_nan=False)

    @field_validator("condition_notes", mode="before")
    @classmethod
    def strip_condition_notes(cls, value: Any) -> Any:
        return _strip_text(value)

    @model_validator(mode="after")
    def populate_length_inches(self) -> "LengthMeasurementCreate":
        """Derive length_inches from length_cm when omitted by the client."""
        if self.length_inches is None:
            self.length_inches = round(self.length_cm / 2.54, 2)
        return self


class LengthMeasurementResponse(BaseModel):
    """Stored longitudinal length measurement record."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    scan_id: UUID | None = None
    visit_date: date
    length_cm: float
    length_inches: float
    calibration_method: CalibrationMethod
    condition_notes: str
    trim_removed_cm: float
    created_at: datetime


class VisitCreate(BaseModel):
    """Payload for logging a haircut visit and expected/actual clipping weights."""

    scan_id: UUID | None = None
    is_synthetic: bool = False
    pre_cut_length_cm: float = Field(..., ge=1.0, le=150.0, allow_inf_nan=False)
    hair_density_level: DensityLevel
    hair_texture: HairTexture
    chosen_cut_type: CutType
    length_removed_cm: float = Field(..., ge=0.2, le=120.0, allow_inf_nan=False)
    wet_or_dry: WetOrDry = "dry"
    predicted_weight_g: float | None = Field(default=None, ge=0.0, le=2000.0, allow_inf_nan=False)
    actual_weight_g: float | None = Field(default=None, ge=0.0, le=2000.0, allow_inf_nan=False)
    visit_date: datetime | None = None
    notes: VisitNotes | None = None

    @model_validator(mode="after")
    def validate_removal_not_exceeding_pre_cut(self) -> "VisitCreate":
        """Ensure hair removed does not exceed pre-cut measured hair length."""
        if self.length_removed_cm > self.pre_cut_length_cm:
            raise ValueError("length_removed_cm cannot exceed pre_cut_length_cm")
        return self


class VisitActualWeightUpdate(BaseModel):
    """Post-cut payload recording actual dry weighed clippings in grams."""

    actual_weight_g: float = Field(..., ge=0.0, le=2000.0, allow_inf_nan=False)
    notes: VisitNotes | None = None


class VisitResponse(BaseModel):
    """Stored haircut visit and clipping weight record."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    scan_id: UUID | None = None
    is_synthetic: bool
    pre_cut_length_cm: float
    hair_density_level: DensityLevel
    hair_texture: HairTexture
    chosen_cut_type: CutType
    length_removed_cm: float
    wet_or_dry: WetOrDry
    predicted_weight_g: float | None = None
    actual_weight_g: float | None = None
    visit_date: datetime
    notes: str | None = None


class DonationTarget(BaseModel):
    """Shared bounds for saved plans and readiness assessments."""

    mode: DonationMode
    organization: DonationOrg | None = None
    target_length_inches: float | None = Field(default=None, ge=0.0, le=40.0, allow_inf_nan=False)

    @model_validator(mode="after")
    def check_custom_target(self) -> "DonationTarget":
        if self.mode == "donation" and self.organization == "custom":
            if self.target_length_inches is None or not 4 <= self.target_length_inches <= 36:
                raise ValueError("Custom target must be between 4 and 36 inches.")
        return self


class DonationPlanUpsert(DonationTarget):
    """Payload to create or update a user's optional donation or selling plan."""

    mode: DonationMode = "none"
    is_eligible: bool = False
    predicted_months_remaining: float | None = Field(default=None, ge=0.0)
    consent_acknowledged: bool = False


class DonationPlanResponse(BaseModel):
    """Stored donation or selling plan record."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    mode: DonationMode
    organization: DonationOrg | None = None
    target_length_inches: float | None = None
    is_eligible: bool
    predicted_months_remaining: float | None = None
    consent_acknowledged: bool
    updated_at: datetime


class WastePredictionRequest(BaseModel):
    """Input features for Module 1 hair clipping waste prediction."""

    sex: SexType | None = None
    pre_cut_length_cm: float = Field(..., ge=1.0, le=150.0, allow_inf_nan=False)
    hair_density_level: DensityLevel
    hair_texture: HairTexture
    cut_type: CutType
    length_removed_cm: float = Field(..., ge=0.2, le=120.0, allow_inf_nan=False)
    wet_or_dry: WetOrDry = "dry"
    use_history_calibration: bool = True

    @model_validator(mode="after")
    def validate_removal_not_exceeding_pre_cut(self) -> "WastePredictionRequest":
        """Ensure hair removed does not exceed pre-cut measured hair length."""
        if self.length_removed_cm > self.pre_cut_length_cm:
            raise ValueError("length_removed_cm cannot exceed pre_cut_length_cm")
        return self


class WastePredictionResponse(BaseModel):
    """Predicted clipping waste in grams with calibration metadata."""

    predicted_weight_g: float
    expected_range_min_g: float
    expected_range_max_g: float
    model_version: str
    history_calibrated: bool
    history_sample_count: int
    calibration_factor: float


class DonationAssessRequest(DonationTarget):
    """Input parameters for Module 2 donation eligibility, selling report, and growth timing."""

    mode: DonationMode = "donation"
    current_length_cm: float | None = Field(default=None, ge=0.5, le=150.0, allow_inf_nan=False)
    condition_notes: str = Field(default="healthy", min_length=1, max_length=255)
    planned_trim_cm_per_quarter: float = Field(default=0.0, ge=0.0, le=30.0, allow_inf_nan=False)
    hair_texture: HairTexture | None = None
    hair_density_level: DensityLevel | None = None
    consent_acknowledged: bool = False
    save_plan: bool = False

    @field_validator("condition_notes", mode="before")
    @classmethod
    def strip_condition_notes(cls, value: Any) -> Any:
        return _strip_text(value)


class SellingReport(BaseModel):
    """Objective length and condition report when user opts to sell hair."""

    current_length_cm: float
    current_length_inches: float
    recommended_trim_for_clean_ends_cm: float
    estimated_sellable_length_inches: float
    condition_grade: str
    hair_texture: str | None = None
    hair_density_level: str | None = None
    guidance_notes: list[str]


class DonationAssessResponse(BaseModel):
    """Module 2 assessment output covering eligibility, timeline, and optional selling report."""

    mode: DonationMode
    organization: DonationOrg | None = None
    program_name: str | None = None
    current_length_cm: float
    current_length_inches: float
    target_length_inches: float | None = None
    length_eligible: bool
    condition_ready: bool
    is_eligible: bool
    remaining_cm: float | None = None
    estimated_growth_rate_cm_per_month: float
    observed_growth_rate_cm_per_month: float | None = None
    estimation_mode: Literal["clinical_prior", "personalized_empirical_bayes"]
    net_growth_rate_cm_per_month: float
    predicted_months_remaining: float | None = None
    estimated_ready_date: date | None = None
    next_checkin_date: date
    bundles_per_wig: int | None = None
    wig_impact_note: str | None = None
    guidance_notes: list[str]
    selling_report: SellingReport | None = None
    disclaimer: str
    plan_saved: bool = False


PrimaryConcernType = Literal[
    "healthy", "dry", "minor_split_ends", "severe_split_ends", "scalp_concern"
]
LengthPreferenceType = Literal["preserve", "moderate", "short_reset"]
MaintenancePreferenceType = Literal["low", "medium", "high"]
DonationGoalType = Literal["none", "growing_to_donate", "ready_to_donate", "selling"]


class RecommendationRequest(BaseModel):
    """Input profile and scan context for Module 4 concern-aware haircut ranking."""

    sex: SexType | None = None
    current_length_cm: float = Field(..., ge=2.0, le=150.0)
    hair_texture: HairTexture = "straight"
    hair_density_level: DensityLevel = "medium"
    face_shape: FaceShape = "Oval"
    primary_concern: PrimaryConcernType = "healthy"
    length_preference: LengthPreferenceType = "moderate"
    maintenance_preference: MaintenancePreferenceType = "low"
    donation_goal: DonationGoalType = "none"
    top_k: int = Field(default=5, ge=1, le=5)


class ScoreBreakdown(BaseModel):
    """Weighted subscore breakdown for transparent haircut ranking."""

    concern_resolution: float
    face_and_texture: float
    maintenance_and_preference: float
    donation_alignment: float


class HaircutRecommendationItem(BaseModel):
    """Single ranked haircut recommendation paired with 3D viewer asset and waste prediction."""

    rank: int
    template_id: str
    glb_asset_path: str
    name: str
    cut_type: CutType
    estimated_removal_cm: float
    estimated_clipping_weight_g: float
    total_score: float
    score_breakdown: ScoreBreakdown
    reason: str
    maintenance_note: str


class RecommendationResponse(BaseModel):
    """Ranked haircut recommendations response."""

    sex: SexType
    primary_concern: PrimaryConcernType
    donation_goal: DonationGoalType
    recommendations: list[HaircutRecommendationItem]


class AnalyticsSummaryResponse(BaseModel):
    """Aggregated SDG 12 waste, longitudinal growth, and model benchmark summary."""

    scan_count: int
    real_visit_count: int
    weighed_visit_count: int
    total_weighed_clippings_g: float
    mean_abs_error_g: float | None = None
    measurement_count: int
    latest_length_cm: float | None = None
    latest_length_inches: float | None = None
    estimated_growth_rate_cm_per_month: float
    growth_estimation_mode: Literal["clinical_prior", "personalized_empirical_bayes"]
    donation_mode: DonationMode | None = None
    donation_organization: DonationOrg | None = None
    donation_is_eligible: bool | None = None
    donation_months_remaining: float | None = None
    bundles_per_wig: int | None = None
    ml_benchmark: dict[str, Any] | None = None
