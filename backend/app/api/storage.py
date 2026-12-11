"""Private Supabase storage signed upload and download URL endpoints."""

from fastapi import APIRouter, Depends

from app.core.auth import AuthenticatedUser, get_current_user
from app.db.repository import HiblaRepository, get_repository
from app.db.schemas import (
    SignedDownloadUrlRequest,
    SignedDownloadUrlResponse,
    SignedUploadUrlRequest,
    SignedUploadUrlResponse,
)

router = APIRouter(prefix="/api/v1/storage", tags=["storage"])


@router.post("/signed-upload", response_model=SignedUploadUrlResponse)
def create_signed_upload_url(
    payload: SignedUploadUrlRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    repo: HiblaRepository = Depends(get_repository),
) -> SignedUploadUrlResponse:
    """Mint a short-lived signed upload URL scoped to `{user_id}/{scan_id}/`."""
    return repo.create_signed_upload_url(current_user.id, payload)


@router.post("/signed-download", response_model=SignedDownloadUrlResponse)
def create_signed_download_url(
    payload: SignedDownloadUrlRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    repo: HiblaRepository = Depends(get_repository),
) -> SignedDownloadUrlResponse:
    """Mint a short-lived signed download URL for an owned private storage object."""
    return repo.create_signed_download_url(current_user.id, payload)
