
"""
FastAPI dependency injection.

Authentication supports:
1. JWT tokens from the Kivviq dashboard.
2. Raw API keys from the Kivviq SDK.

Run access is scoped using API-key database IDs,
never plaintext API-key secrets.
"""

from typing import List
from uuid import UUID

from fastapi import Header, HTTPException, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.user import User
from app.core.security import decode_access_token, is_jwt_token


def get_current_user(
    authorization: str = Header(...),
    db: Session = Depends(get_db),
) -> User:
    """Authenticate a dashboard user using a JWT."""

    if not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=401,
            detail="Invalid authorization format. Use: Bearer <token>",
        )

    token = authorization[len("Bearer "):].strip()

    if not token:
        raise HTTPException(status_code=401, detail="Token required")

    try:
        payload = decode_access_token(token)
        user_id = payload.get("sub")

        if not user_id:
            raise HTTPException(status_code=401, detail="Invalid token")

    except Exception:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired token",
        )

    from app.services.auth_service import AuthService

    user = AuthService.get_user_by_id(
        db=db,
        user_id=user_id,
    )

    if not user:
        raise HTTPException(status_code=401, detail="User not found")

    if not user.is_active:
        raise HTTPException(status_code=401, detail="Account disabled")

    return user


def resolve_api_keys(
    authorization: str = Header(...),
    db: Session = Depends(get_db),
) -> List[UUID]:
    """
    Resolve authorized API-key database IDs.

    Dashboard JWT -> all API-key IDs belonging to the user,
    including revoked keys, to preserve historical run visibility.
    SDK API key -> the ID belonging to the validated API key.
    """

    if not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=401,
            detail="Invalid authorization format",
        )

    token = authorization[len("Bearer "):].strip()

    if not token:
        raise HTTPException(
            status_code=401,
            detail="Token required",
        )

    # Dashboard authentication.
    if is_jwt_token(token):
        try:
            payload = decode_access_token(token)
            user_id = payload.get("sub")

            if not user_id:
                raise HTTPException(
                    status_code=401,
                    detail="Invalid token",
                )

        except Exception:
            raise HTTPException(
                status_code=401,
                detail="Invalid or expired token",
            )

        from app.services.auth_service import AuthService

        user = AuthService.get_user_by_id(
            db=db,
            user_id=user_id,
        )

        if not user:
            raise HTTPException(
                status_code=401,
                detail="User not found",
            )

        if not user.is_active:
            raise HTTPException(
                status_code=401,
                detail="Account disabled",
            )

        return [
            key.id
            for key in user.api_keys
        ]

    # SDK authentication.
    from app.services.key_service import KeyService

    key_record = KeyService.validate_api_key(
        db=db,
        raw_key=token,
    )

    if not key_record:
        raise HTTPException(
            status_code=401,
            detail="Invalid API key",
        )

    return [key_record.id]


def get_sdk_api_key(
    authorization: str = Header(...),
    db: Session = Depends(get_db),
) -> UUID:
    """
    Authenticate an active SDK API key.
    Dashboard JWTs are not accepted for SDK write operations.
    """

    if not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=401,
            detail="Invalid authorization format",
        )

    token = authorization[len("Bearer "):].strip()

    if not token or is_jwt_token(token):
        raise HTTPException(
            status_code=401,
            detail="An active Kivviq SDK API key is required",
        )

    from app.services.key_service import KeyService

    key_record = KeyService.validate_api_key(
        db=db,
        raw_key=token,
    )

    if not key_record:
        raise HTTPException(
            status_code=401,
            detail="Invalid or revoked API key",
        )

    return key_record.id


def get_api_key(
    authorization: str = Header(...),
    db: Session = Depends(get_db),
) -> UUID:
    """
    Resolve one API-key ID.

    Retained for compatibility with endpoints that require
    a single API-key identifier.
    """

    key_ids = resolve_api_keys(
        authorization=authorization,
        db=db,
    )

    if not key_ids:
        raise HTTPException(
            status_code=403,
            detail="No active API keys. Generate one in your dashboard.",
        )

    return key_ids[0]


__all__ = [
    "get_db",
    "get_current_user",
    "get_api_key",
    "get_sdk_api_key",
    "resolve_api_keys",
]
