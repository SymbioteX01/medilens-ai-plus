from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import auth, chat, evidence, health, profile, reports, trends, voice
from app.core.config import get_settings
from app.db.base import Base, engine, ensure_schema_columns


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Ensure local/initial tables exist cleanly if running against fresh SQLite or PostgreSQL
    Base.metadata.create_all(bind=engine)
    ensure_schema_columns(engine)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        description="Context-aware multilingual medical report understanding API",
        version="1.0.0",
        lifespan=lifespan,
    )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, _exc: Exception) -> JSONResponse:
        # ServerErrorMiddleware wraps CORSMiddleware in Starlette, so mirror exact allowlisted origin on 500s
        headers = {}
        origin = request.headers.get("origin")
        if origin and origin.rstrip("/") in settings.cors_origin_list:
            headers["Access-Control-Allow-Origin"] = origin
            headers["Access-Control-Allow-Credentials"] = "true"
            headers["Vary"] = "Origin"
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "An unexpected internal server error occurred."},
            headers=headers,
        )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(profile.router)
    app.include_router(reports.router)
    app.include_router(trends.router)
    app.include_router(chat.router)
    app.include_router(voice.router)
    app.include_router(evidence.router)

    return app


app = create_app()
