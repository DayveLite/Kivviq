"""
Events API endpoints

POST /api/v1/runs/{run_id}/events    Log an event
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.deps import get_db, get_api_key
from app.schemas.event import EventCreate, EventCreateResponse
from app.services.event_service import EventService
from app.services.run_service import RunService

router = APIRouter()


@router.post("/runs/{run_id}/events", response_model=EventCreateResponse, status_code=201)
def create_event(
    run_id: str,
    body: EventCreate,
    api_key: str = Depends(get_api_key),
    db: Session = Depends(get_db)
):
    """
    Log an event inside a run.

    SDK calls this automatically for:
    - LLM calls (OpenAI, Anthropic)
    - Tool calls
    - User input
    - Output
    - Errors
    """
    # Verify run exists and belongs to this API key
    run = RunService.get_run(db=db, run_id=run_id, api_key=api_key)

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