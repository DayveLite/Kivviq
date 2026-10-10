"""
FastAPI dependency injection.

Auth supports two modes:
  1. JWT token  — from dashboard (Authorization: Bearer eyJ...)
  2. API key    — from SDK       (Authorization: Bearer kvq_...)
"""

from fastapi import Header, HTTPException, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.user import User
from app.core.security import decode_access_token, is_jwt_token


def get_current_user(
    authorization: str = Header(...),
    db: Session = Depends(get_db)
) -> User:
    """
    Extract and validate the current user from JWT token.
    Used by dashboard endpoints.
    """
    if not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=401,
            detail="Invalid authorization format. Use: Bearer <token>"
        )

    token = authorization.replace("Bearer ", "").strip()

    if not token:
        raise HTTPException(status_code=401, detail="Token required")

    try:
        payload = decode_access_token(token)
        user_id: str = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=401, detail="Invalid token")
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    from app.services.auth_service import AuthService
    user = AuthService.get_user_by_id(db=db, user_id=user_id)
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    if not user.is_active:
        raise HTTPException(status_code=401, detail="Account disabled")

    return user


def get_api_key(
    authorization: str = Header(...),
    db: Session = Depends(get_db)
) -> str:
    """
    Validate an API key from header.

    Supports:
    - JWT token: decode to get user's API keys
    - Raw API key (kvq_...): validate against APIKey table

    Returns the raw API key string used to scope runs.
    """
    if not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=401,
            detail="Invalid authorization format. Use: Bearer <api_key>"
        )

    token = authorization.replace("Bearer ", "").strip()
    if not token:
        raise HTTPException(status_code=401, detail="API key required")

    # JWT from dashboard — get the user's first active API key
    if is_jwt_token(token):
        try:
            payload = decode_access_token(token)
            user_id = payload.get("sub")
        except Exception:
            raise HTTPException(status_code=401, detail="Invalid token")

        from app.services.auth_service import AuthService
        user = AuthService.get_user_by_id(db=db, user_id=user_id)
        if not user:
            raise HTTPException(status_code=401, detail="User not found")

        # Return the user's key strings for scoping
        active_keys = [k.key for k in user.api_keys if k.is_active]
        if not active_keys:
            raise HTTPException(
                status_code=403,
                detail="No active API keys. Create one in your dashboard."
            )
        # Return a sentinel that encodes all user keys
        return f"__user__{user_id}"

    # Raw API key from SDK — validate against database
    from app.services.key_service import KeyService
    key_record = KeyService.validate_api_key(db=db, raw_key=token)

    if not key_record:
        raise HTTPException(status_code=401, detail="Invalid API key")

    return token


def resolve_api_keys(
    authorization: str = Header(...),
    db: Session = Depends(get_db)
) -> list[str]:
    """
    Resolve the list of API key strings to scope a query.

    JWT → returns all user's active API key strings
    Raw key → returns [that key string]
    """
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Invalid authorization")

    token = authorization.replace("Bearer ", "").strip()
    if not token:
        raise HTTPException(status_code=401, detail="Token required")

    if is_jwt_token(token):
        try:
            payload = decode_access_token(token)
            user_id = payload.get("sub")
        except Exception:
            raise HTTPException(status_code=401, detail="Invalid token")

        from app.services.auth_service import AuthService
        user = AuthService.get_user_by_id(db=db, user_id=user_id)
        if not user:
            raise HTTPException(status_code=401, detail="User not found")

        active_keys = [k.key for k in user.api_keys if k.is_active]
        if not active_keys:
            return []

        return active_keys

    # Raw API key
    from app.services.key_service import KeyService
    key_record = KeyService.validate_api_key(db=db, raw_key=token)
    if not key_record:
        raise HTTPException(status_code=401, detail="Invalid API key")

    return [token]


__all__ = ["get_db", "get_current_user", "get_api_key", "resolve_api_keys"]