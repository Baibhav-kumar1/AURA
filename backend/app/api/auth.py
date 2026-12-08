from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.core.security import (
    create_access_token,
    get_current_user_claims,
    hash_password,
    verify_password,
)
from app.models.db import UserAccount
from app.services.seed import seed_default_mentors

router = APIRouter(prefix="/api/auth", tags=["auth"])


class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=240)
    name: str = Field(default="", max_length=120)
    password: str = Field(..., min_length=6, max_length=128)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=240)
    password: str = Field(..., min_length=1, max_length=128)


@router.get("/config")
async def auth_config():
    return {
        "auth_required": settings.AUTH_REQUIRED,
        "clerk_enabled": bool(settings.CLERK_JWKS_URL),
    }


@router.post("/register")
async def register(payload: RegisterRequest, db: AsyncSession = Depends(get_db)):
    email = payload.email.strip().lower()
    existing = (
        await db.execute(select(UserAccount).where(UserAccount.email == email))
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    total_users = (await db.execute(select(func.count(UserAccount.id)))).scalar_one()
    is_admin = (
        email == settings.ADMIN_EMAIL.strip().lower()
        if settings.ADMIN_EMAIL.strip()
        else total_users == 0
    )

    user = UserAccount(
        email=email,
        name=payload.name.strip() or email.split("@")[0],
        password_hash=hash_password(payload.password),
        is_admin=is_admin,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)

    await seed_default_mentors(db, owner_id=user.id)
    token = create_access_token(user.id, user.email, is_admin=user.is_admin)
    return {
        "access_token": token,
        "user": {
            "id": user.id,
            "email": user.email,
            "name": user.name,
            "is_admin": user.is_admin,
        },
    }


@router.post("/login")
async def login(payload: LoginRequest, db: AsyncSession = Depends(get_db)):
    email = payload.email.strip().lower()
    user = (
        await db.execute(select(UserAccount).where(UserAccount.email == email))
    ).scalar_one_or_none()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    await seed_default_mentors(db, owner_id=user.id)
    token = create_access_token(user.id, user.email, is_admin=user.is_admin)
    return {
        "access_token": token,
        "user": {
            "id": user.id,
            "email": user.email,
            "name": user.name,
            "is_admin": user.is_admin,
        },
    }


@router.get("/me")
async def me(claims: dict = Depends(get_current_user_claims), db: AsyncSession = Depends(get_db)):
    sub = str(claims.get("sub", "local-owner"))
    if sub == "local-owner":
        return {"id": "local-owner", "email": "local@aura.dev", "name": "Local Owner", "is_admin": True}
    user = await db.get(UserAccount, sub)
    if user:
        return {"id": user.id, "email": user.email, "name": user.name, "is_admin": user.is_admin}
    return {
        "id": sub,
        "email": claims.get("email", ""),
        "name": claims.get("name", "User"),
        "is_admin": bool(claims.get("is_admin", False)),
    }
