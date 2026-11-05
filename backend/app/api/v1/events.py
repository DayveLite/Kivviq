
"""
Event API endpoints.
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from uuid import UUID

from app.api.deps import get_db, get_sdk_api_key
from app.schemas.event import EventCreate, EventCreateResponse
from app.services.event_service import EventService
from app.services.run_service import RunService


router = APIRouter()


@router.post(
    "/runs/{run_id}/events",
    response_model=EventCreateResponse,
    status_code=201,
)
def create_event(
    run_id: str,
    body: EventCreate,
    api_key_id: UUID = Depends(get_sdk_api_key),
    db: Session = Depends(get_db),
):
    """Create an event only for a run owned by an authorized API key."""

    run = RunService.get_run_by_keys(
        db=db,
        run_id=run_id,
        api_keys=[api_key_id],
    )

    if not run:
        raise HTTPException(
            status_code=404,
            detail=f"Run {run_id} not found",
        )

    event = EventService.create_event(
        db=db,
        run_id=run_id,
        event_type=body.type,
        name=body.name,
        payload=body.payload,
    )

    if not event:
        raise HTTPException(
            status_code=400,
            detail="Failed to create event",
        )

    return EventCreateResponse(
        event_id=event.id,
        timestamp=event.timestamp,
    )
