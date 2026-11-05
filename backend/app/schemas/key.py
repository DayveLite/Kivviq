
"""
Pydantic schemas for API key management.
"""

from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, Field


class APIKeyCreate(BaseModel):
    name: str = Field(default="Default", min_length=1, max_length=100)


class APIKeyCreateResponse(BaseModel):
    id: UUID
    name: str
    key: str
    key_prefix: str
    is_active: bool
    created_at: datetime
    last_used_at: Optional[datetime] = None


class APIKeyListItem(BaseModel):
    id: UUID
    name: str
    key_prefix: str
    is_active: bool
    created_at: datetime
    last_used_at: Optional[datetime] = None


class APIKeyListResponse(BaseModel):
    keys: list[APIKeyListItem]
    total: int
