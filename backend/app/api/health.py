"""Liveness and database keep-alive routes."""

from fastapi import APIRouter, Depends

from app.core.auth import verify_health_ping_token
from app.core.config import Settings, get_settings
from app.db.repository import HiblaRepository, get_repository
from app.db.schemas import DbHealthResponse, HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def liveness_check(settings: Settings = Depends(get_settings)) -> HealthResponse:
    """Lightweight liveness check with zero database queries."""
    return HealthResponse(status="ok", environment=settings.environment)


@router.get(
    "/health/db",
    response_model=DbHealthResponse,
    dependencies=[Depends(verify_health_ping_token)],
)
def database_keepalive_check(
    repo: HiblaRepository = Depends(get_repository),
) -> DbHealthResponse:
    """Protected DB query check for twice-weekly Supabase keep-alive pings."""
    repo.ping_db()
    return DbHealthResponse(status="ok", database="reachable")
