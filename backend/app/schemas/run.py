"""
Pydantic schemas for Run
"""

from pydantic import BaseModel, ConfigDict
from typing import Optional, List, Literal
from datetime import datetime
from uuid import UUID


class RunCreate(BaseModel):
    """
    Request body for POST /api/v1/runs
    SDK sends: { "name": "my-agent", "metadata": {...} }
    """
    name: str
    metadata: Optional[dict] = None


class RunUpdate(BaseModel):
    """
    Request body for PATCH /api/v1/runs/{run_id}
    Pydantic validates status before reaching route handler.
    """
    status: Literal["success", "error"]
    error_message: Optional[str] = None


class RunResponse(BaseModel):
    """
    Response schema for a single run (no events)
    Used by: POST /runs, GET /runs list
    """
    id: UUID
    name: str
    status: str
    run_metadata: Optional[dict] = None
    started_at: datetime
    ended_at: Optional[datetime] = None
    error_message: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class RunListResponse(BaseModel):
    """
    Response schema for GET /api/v1/runs
    """
    runs: List[RunResponse]
    total: int