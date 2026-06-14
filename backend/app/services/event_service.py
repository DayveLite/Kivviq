"""
Event service — business logic for events

API routes are thin. All logic lives here.
"""

import uuid
from datetime import datetime, timezone

from typing import Optional, List

from sqlalchemy.orm import Session

from app.models.event import Event
from app.models.run import Run


class EventService:

    @staticmethod
    def create_event(
        db: Session,
        run_id: str,
        event_type: str,
        name: str,
        payload: Optional[dict] = None
    ) -> Optional[Event]:
        """
        Log a new event for a run.
        Returns None if run_id is invalid UUID.
        """
        try:
            run_uuid = uuid.UUID(str(run_id))
        except ValueError:
            return None

        event = Event(
            id=uuid.uuid4(),
            run_id=run_uuid,
            type=event_type,
            name=name,
            payload=payload or {},
            timestamp = datetime.now(timezone.utc)
        )

        db.add(event)
        db.commit()
        db.refresh(event)

        return event

    @staticmethod
    def get_events(
        db: Session,
        run_id: str
    ) -> List[Event]:
        """
        Get all events for a run ordered by timestamp.
        """
        try:
            run_uuid = uuid.UUID(str(run_id))
        except ValueError:
            return []

        return (
            db.query(Event)
            .filter(Event.run_id == run_uuid)
            .order_by(Event.timestamp.asc())
            .all()
        )