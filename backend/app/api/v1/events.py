from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List

from app.api.deps import get_db, resolve_api_keys
from app.schemas.event import EventCreate, EventCreateResponse
from app.services.event_service import EventService
from app.services.run_service import RunService

router = APIRouter()


@router.post("/runs/{run_id}/events", response_model=EventCreateResponse, status_code=201)
def create_event(
    run_id: str,
    body: EventCreate,
    api_keys: List[str] = Depends(resolve_api_keys),
    db: Session = Depends(get_db)
):
    run = RunService.get_run_by_keys(
        db=db,
        run_id=run_id,
        api_keys=api_keys
    )

    if not run:
        raise HTTPException(
            status_code=404,
            detail=f"Run {run_id} not found"
        )

    event = EventService.create_event(
        db=db,
        run_id=run_id,
        event_type=body.type,
        name=body.name,
        payload=body.payload
    )

    if not event:
        raise HTTPException(
            status_code=400,
            detail="Failed to create event"
        )

    return EventCreateResponse(
        event_id=event.id,
        timestamp=event.timestamp
    )