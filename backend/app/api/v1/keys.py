"""
API key management endpoints
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.deps import get_db, get_current_user
from app.models.user import User
from app.schemas.key import APIKeyCreate, APIKeyResponse, APIKeyListResponse
from app.services.key_service import KeyService

router = APIRouter()


@router.post("/keys", response_model=APIKeyResponse, status_code=201)
def create_key(
    body: APIKeyCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Generate a new API key. Use this in your SDK."""
    key = KeyService.create_key(db=db, user=current_user, name=body.name)
    return APIKeyResponse.model_validate(key)


@router.get("/keys", response_model=APIKeyListResponse)
def list_keys(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """List all active API keys for current user."""
    keys = KeyService.list_keys(db=db, user=current_user)
    return APIKeyListResponse(
        keys=[APIKeyResponse.model_validate(k) for k in keys],
        total=len(keys)
    )


@router.delete("/keys/{key_id}", status_code=204)
def revoke_key(
    key_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Revoke an API key. This cannot be undone."""
    revoked = KeyService.revoke_key(
        db=db,
        key_id=key_id,
        user=current_user
    )
    if not revoked:
        raise HTTPException(status_code=404, detail="Key not found")