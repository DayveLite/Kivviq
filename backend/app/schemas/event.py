"""
Pydantic schemas for Event
"""

from pydantic import BaseModel, ConfigDict
from typing import Optional, Literal
from datetime import datetime
from uuid import UUID


class EventCreate(BaseModel):
    """
    Request body for POST /api/v1/runs/{run_id}/events
    SDK sends: { "type": "LLM_CALL", "name": "openai_gpt4", "payload": {...} }
    """
    type: Literal["LLM_CALL", "TOOL_CALL", "USER_INPUT", "OUTPUT", "ERROR"]
    name: str
    payload: Optional[dict] = None


class EventResponse(BaseModel):
    """
    Response schema for a single event
    """
    id: UUID
    run_id: UUID
    type: str
    name: str
    payload: Optional[dict] = None
    timestamp: datetime

    model_config = ConfigDict(from_attributes=True)


class EventCreateResponse(BaseModel):
    """
    Response schema for POST /api/v1/runs/{run_id}/events
    """
    event_id: UUID
    timestamp: datetime