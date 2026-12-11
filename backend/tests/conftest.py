"""Shared pytest fixtures, in-memory repository, and JWT test helpers."""

from collections.abc import Generator
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from uuid import UUID, uuid4

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import HTTPException, status
from fastapi.testclient import TestClient

from app.core.auth import get_jwk_client
from app.core.config import Settings, get_settings
from app.db.repository import (
    build_safe_object_path,
    get_repository,
    validate_user_object_path,
)
from app.db.schemas import (
    DonationPlanResponse,
    DonationPlanUpsert,
    HairScanCreate,
    HairScanResponse,
    LengthMeasurementCreate,
    LengthMeasurementResponse,
    ProfileResponse,
    ProfileUpdateRequest,
    SignedDownloadUrlRequest,
    SignedDownloadUrlResponse,
    SignedUploadUrlRequest,
    SignedUploadUrlResponse,
    VisitActualWeightUpdate,
    VisitCreate,
    VisitResponse,
)
from app.main import app

TEST_HS256_SECRET = "unit-test-hs256-signing-secret-32chars"
TEST_HEALTH_TOKEN = "unit-test-health-ping-token"
TEST_SUPABASE_URL = "https://example.supabase.co"
USER_A_ID = "11111111-1111-4111-8111-111111111111"
USER_B_ID = "22222222-2222-4222-8222-222222222222"


class InMemoryRepository:
    """In-memory implementation of HiblaRepository for fast isolated tests."""

    def __init__(self) -> None:
        self.db_reachable = True
        self.profiles: dict[str, ProfileResponse] = {}
        self.scans: list[HairScanResponse] = []
        self.measurements: list[LengthMeasurementResponse] = []
        self.visits: list[VisitResponse] = []
        self.donation_plans: dict[str, DonationPlanResponse] = {}

    def ping_db(self) -> None:
        if not self.db_reachable:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database connectivity check failed.",
            )

    def get_profile(self, user_id: str) -> ProfileResponse:
        if user_id not in self.profiles:
            self.profiles[user_id] = ProfileResponse(
                id=UUID(user_id),
                anonymized_code=None,
                sex=None,
                created_at=datetime.now(UTC),
            )
        return self.profiles[user_id]

    def update_profile(self, user_id: str, payload: ProfileUpdateRequest) -> ProfileResponse:
        current = self.get_profile(user_id)
        updates = payload.model_dump(exclude_none=True)
        if "anonymized_code" in updates:
            for other_id, other in self.profiles.items():
                if other_id != user_id and other.anonymized_code == updates["anonymized_code"]:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="anonymized_code is already assigned to another profile.",
                    )
        updated = current.model_copy(update=updates)
        self.profiles[user_id] = updated
        return updated

    def create_signed_upload_url(
        self, user_id: str, payload: SignedUploadUrlRequest
    ) -> SignedUploadUrlResponse:
        object_path = build_safe_object_path(
            user_id=user_id,
            scan_id=payload.scan_id,
            angle=payload.angle,
            file_extension=payload.file_extension,
        )
        return SignedUploadUrlResponse(
            object_path=object_path,
            signed_url=f"https://storage.local/upload/{object_path}?token=dummy-upload-token",
            token="dummy-upload-token",
        )

    def create_signed_download_url(
        self, user_id: str, payload: SignedDownloadUrlRequest
    ) -> SignedDownloadUrlResponse:
        object_path = validate_user_object_path(user_id, payload.object_path)
        return SignedDownloadUrlResponse(
            object_path=object_path,
            signed_url=f"https://storage.local/download/{object_path}?expires={payload.expires_in}",
            expires_in=payload.expires_in,
        )

    def _ensure_scan_owned(self, user_id: str, scan_id: UUID | None) -> None:
        if scan_id is None:
            return
        if not any(s.id == scan_id and str(s.user_id) == user_id for s in self.scans):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Referenced hair scan not found.",
            )

    def create_scan(self, user_id: str, payload: HairScanCreate) -> HairScanResponse:
        for path in payload.image_paths_json.values():
            validate_user_object_path(user_id, path)
        if payload.scan_glb_path is not None:
            validate_user_object_path(user_id, payload.scan_glb_path)

        scan = HairScanResponse(
            id=payload.id or uuid4(),
            user_id=UUID(user_id),
            image_paths_json=payload.image_paths_json,
            scan_glb_path=payload.scan_glb_path,
            detected_face_shape=payload.detected_face_shape,
            detected_hair_type=payload.detected_hair_type,
            detected_hair_color_hex=payload.detected_hair_color_hex,
            concern_scores_json=payload.concern_scores_json,
            calibration_method=payload.calibration_method,
            measured_length_cm=payload.measured_length_cm,
            created_at=datetime.now(UTC),
        )
        self.scans.append(scan)
        return scan

    def list_scans(self, user_id: str, limit: int = 50) -> list[HairScanResponse]:
        items = [s for s in self.scans if str(s.user_id) == user_id]
        items.sort(key=lambda s: s.created_at, reverse=True)
        return items[:limit]

    def get_scan(self, user_id: str, scan_id: UUID) -> HairScanResponse:
        for scan in self.scans:
            if scan.id == scan_id and str(scan.user_id) == user_id:
                return scan
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Hair scan not found.",
        )

    def create_measurement(
        self, user_id: str, payload: LengthMeasurementCreate
    ) -> LengthMeasurementResponse:
        self._ensure_scan_owned(user_id, payload.scan_id)
        item = LengthMeasurementResponse(
            id=uuid4(),
            user_id=UUID(user_id),
            scan_id=payload.scan_id,
            visit_date=payload.visit_date,
            length_cm=payload.length_cm,
            length_inches=payload.length_inches if payload.length_inches is not None else round(payload.length_cm / 2.54, 2),
            calibration_method=payload.calibration_method,
            condition_notes=payload.condition_notes,
            trim_removed_cm=payload.trim_removed_cm,
            created_at=datetime.now(UTC),
        )
        self.measurements.append(item)
        return item

    def list_measurements(
        self, user_id: str, limit: int = 100
    ) -> list[LengthMeasurementResponse]:
        items = [m for m in self.measurements if str(m.user_id) == user_id]
        items.sort(key=lambda m: (m.visit_date, m.created_at))
        return items[:limit]

    def create_visit(self, user_id: str, payload: VisitCreate) -> VisitResponse:
        self._ensure_scan_owned(user_id, payload.scan_id)
        item = VisitResponse(
            id=uuid4(),
            user_id=UUID(user_id),
            scan_id=payload.scan_id,
            is_synthetic=payload.is_synthetic,
            pre_cut_length_cm=payload.pre_cut_length_cm,
            hair_density_level=payload.hair_density_level,
            hair_texture=payload.hair_texture,
            chosen_cut_type=payload.chosen_cut_type,
            length_removed_cm=payload.length_removed_cm,
            wet_or_dry=payload.wet_or_dry,
            predicted_weight_g=payload.predicted_weight_g,
            actual_weight_g=payload.actual_weight_g,
            visit_date=payload.visit_date or datetime.now(UTC),
            notes=payload.notes,
        )
        self.visits.append(item)
        return item

    def list_visits(self, user_id: str, limit: int = 100) -> list[VisitResponse]:
        items = [v for v in self.visits if str(v.user_id) == user_id]
        items.sort(key=lambda v: v.visit_date, reverse=True)
        return items[:limit]

    def update_visit_actual_weight(
        self, user_id: str, visit_id: UUID, payload: VisitActualWeightUpdate
    ) -> VisitResponse:
        for idx, visit in enumerate(self.visits):
            if visit.id == visit_id and str(visit.user_id) == user_id:
                updates = payload.model_dump(exclude_none=True)
                updated = visit.model_copy(update=updates)
                self.visits[idx] = updated
                return updated
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Visit record not found.",
        )

    def get_donation_plan(self, user_id: str) -> DonationPlanResponse:
        plan = self.donation_plans.get(user_id)
        if plan is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Donation plan not configured yet.",
            )
        return plan

    def upsert_donation_plan(
        self, user_id: str, payload: DonationPlanUpsert
    ) -> DonationPlanResponse:
        existing = self.donation_plans.get(user_id)
        plan_id = existing.id if existing is not None else uuid4()
        plan = DonationPlanResponse(
            id=plan_id,
            user_id=UUID(user_id),
            mode=payload.mode,
            organization=payload.organization,
            target_length_inches=payload.target_length_inches,
            is_eligible=payload.is_eligible,
            predicted_months_remaining=payload.predicted_months_remaining,
            consent_acknowledged=payload.consent_acknowledged,
            updated_at=datetime.now(UTC),
        )
        self.donation_plans[user_id] = plan
        return plan


def make_hs256_token(
    sub: str = USER_A_ID,
    exp_delta: timedelta = timedelta(minutes=15),
    aud: str = "authenticated",
    secret: str = TEST_HS256_SECRET,
) -> str:
    """Generate a test HS256 JWT dynamically at runtime."""
    now = datetime.now(UTC)
    payload = {
        "sub": sub,
        "aud": aud,
        "role": "authenticated",
        "email": "test-subject@example.local",
        "iat": int(now.timestamp()),
        "exp": int((now + exp_delta).timestamp()),
    }
    return jwt.encode(payload, secret, algorithm="HS256")


def make_none_alg_token(sub: str = USER_A_ID) -> str:
    """Generate an unsigned alg=none JWT dynamically to verify rejection."""
    now = datetime.now(UTC)
    payload = {
        "sub": sub,
        "aud": "authenticated",
        "exp": int((now + timedelta(minutes=15)).timestamp()),
    }
    return jwt.encode(payload, None, algorithm="none")


@pytest.fixture()
def test_settings() -> Settings:
    """Provide isolated test settings without reading real .env credentials."""
    return Settings(
        environment="test",
        cors_origins="http://localhost:5173",
        supabase_url=TEST_SUPABASE_URL,
        supabase_service_role_key="test-service-role-key",
        supabase_jwt_secret=TEST_HS256_SECRET,
        supabase_storage_bucket="hair-scans",
        health_ping_token=TEST_HEALTH_TOKEN,
    )


@pytest.fixture()
def repo() -> InMemoryRepository:
    """Provide a fresh in-memory repository per test."""
    return InMemoryRepository()


@pytest.fixture()
def client(
    repo: InMemoryRepository, test_settings: Settings
) -> Generator[TestClient, None, None]:
    """Provide a FastAPI TestClient wired to InMemoryRepository and test Settings."""
    get_jwk_client.cache_clear()
    app.dependency_overrides[get_settings] = lambda: test_settings
    app.dependency_overrides[get_repository] = lambda: repo
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    get_jwk_client.cache_clear()


@pytest.fixture()
def rsa_keypair() -> tuple[rsa.RSAPrivateKey, rsa.RSAPublicKey]:
    """Generate an ephemeral RSA keypair for RS256 JWKS verification tests."""
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    return private_key, private_key.public_key()


def auth_headers(token: str) -> dict[str, str]:
    """Format a Bearer Authorization header dictionary."""
    return {"Authorization": f"Bearer {token}"}


def stub_jwk_client(public_key: rsa.RSAPublicKey):
    """Create a stub PyJWKClient returning the given ephemeral public key."""

    class _StubJwkClient:
        def get_signing_key_from_jwt(self, _token: str) -> SimpleNamespace:
            return SimpleNamespace(key=public_key)

    return _StubJwkClient()
