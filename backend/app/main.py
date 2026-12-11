"""FastAPI application entrypoint for hibla."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import (
    analytics,
    donation,
    health,
    measurements,
    predictions,
    profile,
    recommendations,
    scans,
    storage,
    visits,
)
from app.core.config import get_settings


def create_app() -> FastAPI:
    """Construct and configure the FastAPI application instance."""
    settings = get_settings()

    app = FastAPI(
        title="hibla API",
        version="0.1.0",
        description=(
            "Backend API for hibla: hair scan logging, longitudinal growth tracking, "
            "donation readiness, and clipping waste records."
        ),
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health.router)
    app.include_router(profile.router)
    app.include_router(storage.router)
    app.include_router(scans.router)
    app.include_router(measurements.router)
    app.include_router(visits.router)
    app.include_router(donation.router)
    app.include_router(predictions.router)
    app.include_router(recommendations.router)
    app.include_router(analytics.router)

    return app


app = create_app()
