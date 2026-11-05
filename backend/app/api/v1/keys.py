
"""
API key management endpoints.
"""

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from app.api.deps import get_db, get_current_user
from app.models.user import User
from app.schemas.key import (
    APIKeyCreate,
    APIKeyCreateResponse,
    APIKeyListResponse,
    APIKeyListItem,
)
from app.services.key_service import KeyService


router = APIRouter()


@router.post(
    "/keys",
    response_model=APIKeyCreateResponse,
    status_code=201,
)
def create_key(
    body: APIKeyCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Generate a new API key. The full secret is returned only once."""

    try:
        key_record, raw_key = KeyService.create_key(
            db=db,
            user=current_user,
            name=body.name,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    return APIKeyCreateResponse(
        id=key_record.id,
        name=key_record.name,
        key=raw_key,
        key_prefix=key_record.key_prefix,
        is_active=key_record.is_active,
        created_at=key_record.created_at,
        last_used_at=key_record.last_used_at,
    )


@router.get("/keys", response_model=APIKeyListResponse)
def list_keys(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List all API keys without exposing their secrets."""

    keys = KeyService.list_keys(db=db, user=current_user)

    return APIKeyListResponse(
        keys=[
            APIKeyListItem(
                id=key.id,
                name=key.name,
                key_prefix=key.key_prefix,
                is_active=key.is_active,
                created_at=key.created_at,
                last_used_at=key.last_used_at,
            )
            for key in keys
        ],
        total=len(keys),
    )


@router.delete("/keys/{key_id}", status_code=204)
def revoke_key(
    key_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Revoke an API key."""

    revoked = KeyService.revoke_key(
        db=db,
        key_id=key_id,
        user=current_user,
    )

    if not revoked:
        raise HTTPException(status_code=404, detail="Key not found")

    return Response(status_code=204)
