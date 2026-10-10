"""
Pydantic schemas for API key management
"""

from pydantic import BaseModel
from datetime import datetime
from typing import Optional
from uuid import UUID


class APIKeyCreate(BaseModel):
    name: str = "Default"


class APIKeyResponse(BaseModel):
    id: UUID
    name: str
    key: str
    is_active: bool
    created_at: datetime
    last_used_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class APIKeyListResponse(BaseModel):
    keys: list[APIKeyResponse]
    total: int