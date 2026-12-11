"""Repository protocol and Supabase persistence/storage implementation."""

from datetime import UTC, datetime
from functools import lru_cache
from typing import Any, Protocol
from uuid import UUID

from fastapi import Depends, HTTPException, status
from postgrest.exceptions import APIError
from supabase import Client, create_client

from app.core.config import Settings, get_settings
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


def build_safe_object_path(user_id: str, scan_id: UUID, angle: str, file_extension: str) -> str:
    """Build deterministic user-scoped storage path `{user_id}/{scan_id}/{angle}.{ext}`."""
    return f"{user_id}/{scan_id}/{angle}.{file_extension}"


def validate_user_object_path(user_id: str, object_path: str) -> str:
    """Reject traversal/cross-user paths and verify path ownership under `{user_id}/`."""
    if (
        not object_path
        or "\x00" in object_path
        or "\\" in object_path
        or "://" in object_path
        or object_path.startswith("/")
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid storage object path.",
        )

    parts = object_path.split("/")
    if len(parts) < 2 or any(part in {"", ".", ".."} for part in parts):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid storage object path segments.",
        )

    if parts[0] != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Storage object does not belong to the authenticated user.",
        )

    return object_path


class HiblaRepository(Protocol):
    """Abstract data access interface for hibla backend endpoints."""

    def ping_db(self) -> None: ...

    def get_profile(self, user_id: str) -> ProfileResponse: ...

    def update_profile(self, user_id: str, payload: ProfileUpdateRequest) -> ProfileResponse: ...

    def create_signed_upload_url(
        self, user_id: str, payload: SignedUploadUrlRequest
    ) -> SignedUploadUrlResponse: ...

    def create_signed_download_url(
        self, user_id: str, payload: SignedDownloadUrlRequest
    ) -> SignedDownloadUrlResponse: ...

    def create_scan(self, user_id: str, payload: HairScanCreate) -> HairScanResponse: ...

    def list_scans(self, user_id: str, limit: int = 50) -> list[HairScanResponse]: ...

    def get_scan(self, user_id: str, scan_id: UUID) -> HairScanResponse: ...

    def create_measurement(
        self, user_id: str, payload: LengthMeasurementCreate
    ) -> LengthMeasurementResponse: ...

    def list_measurements(
        self, user_id: str, limit: int = 100
    ) -> list[LengthMeasurementResponse]: ...

    def create_visit(self, user_id: str, payload: VisitCreate) -> VisitResponse: ...

    def list_visits(self, user_id: str, limit: int = 100) -> list[VisitResponse]: ...

    def update_visit_actual_weight(
        self, user_id: str, visit_id: UUID, payload: VisitActualWeightUpdate
    ) -> VisitResponse: ...

    def get_donation_plan(self, user_id: str) -> DonationPlanResponse: ...

    def upsert_donation_plan(
        self, user_id: str, payload: DonationPlanUpsert
    ) -> DonationPlanResponse: ...


@lru_cache(maxsize=2)
def _get_supabase_client(supabase_url: str, service_role_key: str) -> Client:
    return create_client(supabase_url, service_role_key)


class SupabaseRepository:
    """Supabase REST + Storage adapter implementing HiblaRepository."""

    def __init__(self, client: Client, storage_bucket: str) -> None:
        self._client = client
        self._bucket = storage_bucket

    def _ensure_scan_owned(self, user_id: str, scan_id: UUID | None) -> None:
        if scan_id is None:
            return
        resp = (
            self._client.table("hair_scans")
            .select("id")
            .eq("id", str(scan_id))
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        if not resp.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Referenced hair scan not found.",
            )

    def _validate_scan_paths(self, user_id: str, payload: HairScanCreate) -> None:
        for path in payload.image_paths_json.values():
            validate_user_object_path(user_id, path)
        if payload.scan_glb_path is not None:
            validate_user_object_path(user_id, payload.scan_glb_path)

    def ping_db(self) -> None:
        try:
            self._client.table("profiles").select("id").limit(1).execute()
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database connectivity check failed.",
            ) from exc

    def get_profile(self, user_id: str) -> ProfileResponse:
        resp = self._client.table("profiles").select("*").eq("id", user_id).limit(1).execute()
        if resp.data:
            return ProfileResponse.model_validate(resp.data[0])

        inserted = (
            self._client.table("profiles")
            .upsert({"id": user_id}, on_conflict="id")
            .execute()
        )
        return ProfileResponse.model_validate(inserted.data[0])

    def update_profile(self, user_id: str, payload: ProfileUpdateRequest) -> ProfileResponse:
        updates = payload.model_dump(exclude_none=True)
        if not updates:
            return self.get_profile(user_id)

        try:
            resp = (
                self._client.table("profiles")
                .upsert({"id": user_id, **updates}, on_conflict="id")
                .execute()
            )
        except APIError as exc:
            if exc.code == "23505":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="anonymized_code is already assigned to another profile.",
                ) from exc
            raise
        return ProfileResponse.model_validate(resp.data[0])

    def create_signed_upload_url(
        self, user_id: str, payload: SignedUploadUrlRequest
    ) -> SignedUploadUrlResponse:
        object_path = build_safe_object_path(
            user_id=user_id,
            scan_id=payload.scan_id,
            angle=payload.angle,
            file_extension=payload.file_extension,
        )
        signed = self._client.storage.from_(self._bucket).create_signed_upload_url(object_path)
        signed_url = signed.get("signed_url") or signed.get("signedUrl")
        token = signed.get("token")
        if not signed_url or not token:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Storage provider failed to issue a signed upload URL.",
            )
        return SignedUploadUrlResponse(
            object_path=object_path,
            signed_url=signed_url,
            token=token,
        )

    def create_signed_download_url(
        self, user_id: str, payload: SignedDownloadUrlRequest
    ) -> SignedDownloadUrlResponse:
        object_path = validate_user_object_path(user_id, payload.object_path)
        signed = self._client.storage.from_(self._bucket).create_signed_url(
            object_path, payload.expires_in
        )
        signed_url = signed.get("signedURL") or signed.get("signedUrl")
        if not signed_url:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Storage object not found or signed URL unavailable.",
            )
        return SignedDownloadUrlResponse(
            object_path=object_path,
            signed_url=signed_url,
            expires_in=payload.expires_in,
        )

    def create_scan(self, user_id: str, payload: HairScanCreate) -> HairScanResponse:
        self._validate_scan_paths(user_id, payload)
        row: dict[str, Any] = {
            "user_id": user_id,
            **payload.model_dump(mode="json", exclude_none=True),
        }
        resp = self._client.table("hair_scans").insert(row).execute()
        return HairScanResponse.model_validate(resp.data[0])

    def list_scans(self, user_id: str, limit: int = 50) -> list[HairScanResponse]:
        resp = (
            self._client.table("hair_scans")
            .select("*")
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .limit(limit)
            .execute()
        )
        return [HairScanResponse.model_validate(row) for row in resp.data]

    def get_scan(self, user_id: str, scan_id: UUID) -> HairScanResponse:
        resp = (
            self._client.table("hair_scans")
            .select("*")
            .eq("id", str(scan_id))
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        if not resp.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Hair scan not found.",
            )
        return HairScanResponse.model_validate(resp.data[0])

    def create_measurement(
        self, user_id: str, payload: LengthMeasurementCreate
    ) -> LengthMeasurementResponse:
        self._ensure_scan_owned(user_id, payload.scan_id)
        row: dict[str, Any] = {
            "user_id": user_id,
            **payload.model_dump(mode="json", exclude_none=True),
        }
        resp = self._client.table("length_measurements").insert(row).execute()
        return LengthMeasurementResponse.model_validate(resp.data[0])

    def list_measurements(
        self, user_id: str, limit: int = 100
    ) -> list[LengthMeasurementResponse]:
        resp = (
            self._client.table("length_measurements")
            .select("*")
            .eq("user_id", user_id)
            .order("visit_date", desc=False)
            .order("created_at", desc=False)
            .limit(limit)
            .execute()
        )
        return [LengthMeasurementResponse.model_validate(row) for row in resp.data]

    def create_visit(self, user_id: str, payload: VisitCreate) -> VisitResponse:
        self._ensure_scan_owned(user_id, payload.scan_id)
        row: dict[str, Any] = {
            "user_id": user_id,
            **payload.model_dump(mode="json", exclude_none=True),
        }
        resp = self._client.table("visits").insert(row).execute()
        return VisitResponse.model_validate(resp.data[0])

    def list_visits(self, user_id: str, limit: int = 100) -> list[VisitResponse]:
        resp = (
            self._client.table("visits")
            .select("*")
            .eq("user_id", user_id)
            .order("visit_date", desc=True)
            .limit(limit)
            .execute()
        )
        return [VisitResponse.model_validate(row) for row in resp.data]

    def update_visit_actual_weight(
        self, user_id: str, visit_id: UUID, payload: VisitActualWeightUpdate
    ) -> VisitResponse:
        updates = payload.model_dump(exclude_none=True)
        resp = (
            self._client.table("visits")
            .update(updates)
            .eq("id", str(visit_id))
            .eq("user_id", user_id)
            .execute()
        )
        if not resp.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Visit record not found.",
            )
        return VisitResponse.model_validate(resp.data[0])

    def get_donation_plan(self, user_id: str) -> DonationPlanResponse:
        resp = (
            self._client.table("donation_plans")
            .select("*")
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        if not resp.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Donation plan not configured yet.",
            )
        return DonationPlanResponse.model_validate(resp.data[0])

    def upsert_donation_plan(
        self, user_id: str, payload: DonationPlanUpsert
    ) -> DonationPlanResponse:
        row: dict[str, Any] = {
            "user_id": user_id,
            **payload.model_dump(mode="json"),
            "updated_at": datetime.now(UTC).isoformat(),
        }
        resp = (
            self._client.table("donation_plans")
            .upsert(row, on_conflict="user_id")
            .execute()
        )
        return DonationPlanResponse.model_validate(resp.data[0])


def get_repository(settings: Settings = Depends(get_settings)) -> HiblaRepository:
    """FastAPI dependency yielding a configured SupabaseRepository."""
    supabase_url = settings.supabase_url.strip()
    service_key = settings.supabase_service_role_key.strip()
    if not supabase_url or not service_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase credentials are not configured on the server.",
        )
    client = _get_supabase_client(supabase_url, service_key)
    return SupabaseRepository(client=client, storage_bucket=settings.supabase_storage_bucket)
