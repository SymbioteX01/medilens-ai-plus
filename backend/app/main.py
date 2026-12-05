from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import auth, chat, health, profile, reports
from app.core.config import get_settings
from app.db.base import Base, engine


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Ensure local/initial tables exist cleanly if running against fresh SQLite or PostgreSQL
    Base.metadata.create_all(bind=engine)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        description="Context-aware multilingual medical report understanding API",
        version="1.0.0",
        lifespan=lifespan,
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
    app.include_router(chat.router)

    return app


app = create_app()
