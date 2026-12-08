from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import auth, knowledge, memory, mentors, sessions, voice
from app.core.config import settings
from app.core.database import AsyncSessionLocal, init_db
from app.services.seed import seed_default_mentors


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    async with AsyncSessionLocal() as db:
        await seed_default_mentors(db)
    yield


app = FastAPI(
    title=settings.APP_NAME,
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

app.include_router(auth.router)
app.include_router(mentors.router)
app.include_router(memory.router)
app.include_router(knowledge.router)
app.include_router(sessions.router)
app.include_router(voice.router)


@app.get("/health")
async def health_check():
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "database": "postgresql" if settings.is_postgres else "sqlite",
    }
