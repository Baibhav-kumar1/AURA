from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

import jwt
from fastapi import Depends, Header, HTTPException, status

from app.core.config import settings


def mask_api_key(key: str) -> str:
    if not key:
        return ""
    if len(key) <= 10:
        return "*" * len(key)
    return f"{key[:5]}...{key[-4:]}"


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    derived = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1)
    return f"{salt}${derived.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt, expected_hex = stored_hash.split("$", 1)
        derived = hashlib.scrypt(
            password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1
        )
        return hmac.compare_digest(derived.hex(), expected_hex)
    except Exception:
        return False


def create_access_token(user_id: str, email: str, is_admin: bool = False) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "email": email,
        "is_admin": is_admin,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=settings.JWT_EXPIRE_HOURS)).timestamp()),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm="HS256")


def decode_bearer_token(token: str) -> Dict[str, Any]:
    if settings.CLERK_JWKS_URL:
        jwks_client = jwt.PyJWKClient(settings.CLERK_JWKS_URL)
        signing_key = jwks_client.get_signing_key_from_jwt(token)
        return jwt.decode(token, signing_key.key, algorithms=["RS256"])
    return jwt.decode(token, settings.JWT_SECRET, algorithms=["HS256"])


async def get_current_user_claims(
    authorization: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    if not settings.AUTH_REQUIRED:
        return {"sub": "local-owner", "email": "local@aura.dev", "is_admin": True}

    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )

    token = authorization.split(" ", 1)[1].strip()
    try:
        return decode_bearer_token(token)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid authentication token: {exc}",
        ) from exc


async def get_current_user_id(claims: Dict[str, Any] = Depends(get_current_user_claims)) -> str:
    return str(claims.get("sub", "local-owner"))


async def require_admin_user(claims: Dict[str, Any] = Depends(get_current_user_claims)) -> str:
    if settings.AUTH_REQUIRED and not claims.get("is_admin", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only workspace administrators can modify server-wide provider API keys.",
        )
    return str(claims.get("sub", "local-owner"))


def verify_ws_token(token: str) -> Optional[str]:
    if not settings.AUTH_REQUIRED:
        return "local-owner"
    if not token:
        return None
    try:
        payload = decode_bearer_token(token)
        return str(payload.get("sub", "")) or None
    except Exception:
        return None
