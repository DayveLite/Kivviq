"""
Tests for EventService — business logic layer.
"""

import pytest
from datetime import datetime, timedelta

from app.db.session import SessionLocal
from app.services.run_service import RunService
from app.services.event_service import EventService
from app.models.run import Run


@pytest.fixture
def db(test_api_key_id):
    session = SessionLocal()
    session.api_key_id = test_api_key_id

    yield session

    session.query(Run).filter(
        Run.api_key_id == test_api_key_id
    ).delete(synchronize_session=False)

    session.commit()
    session.close()


@pytest.fixture
def run(db):
    """Create a test run and return it."""
    return RunService.create_run(
        db=db,
        name="test-agent",
        api_key_id=db.api_key_id
    )


class TestCreateEvent:

    def test_creates_event_with_correct_type(self, db, run):
        event = EventService.create_event(
            db=db,
            run_id=str(run.id),
            event_type="LLM_CALL",
            name="openai_gpt4"
        )
        assert event is not None
        assert event.type == "LLM_CALL"

    def test_creates_event_with_correct_name(self, db, run):
        event = EventService.create_event(
            db=db,
            run_id=str(run.id),
            event_type="TOOL_CALL",
            name="search_flights"
        )
        assert event.name == "search_flights"

    def test_creates_event_with_payload(self, db, run):
        payload = {"model": "gpt-4", "tokens_in": 125}
        event = EventService.create_event(
            db=db,
            run_id=str(run.id),
            event_type="LLM_CALL",
            name="openai",
            payload=payload
        )
        assert event.payload == payload

    def test_creates_event_with_timestamp(self, db, run):
        event = EventService.create_event(
            db=db,
            run_id=str(run.id),
            event_type="USER_INPUT",
            name="question"
        )
        assert event.timestamp is not None
        assert event.timestamp > datetime.utcnow() - timedelta(seconds=5)

    def test_creates_event_linked_to_run(self, db, run):
        event = EventService.create_event(
            db=db,
            run_id=str(run.id),
            event_type="OUTPUT",
            name="response"
        )
        assert str(event.run_id) == str(run.id)

    def test_returns_none_for_invalid_uuid(self, db):
        event = EventService.create_event(
            db=db,
            run_id="not-a-valid-uuid",
            event_type="LLM_CALL",
            name="test"
        )
        assert event is None

    def test_creates_all_event_types(self, db, run):
        event_types = [
            "LLM_CALL",
            "TOOL_CALL",
            "USER_INPUT",
            "OUTPUT",
            "ERROR"
        ]
        for event_type in event_types:
            event = EventService.create_event(
                db=db,
                run_id=str(run.id),
                event_type=event_type,
                name="test_event"
            )
            assert event is not None
            assert event.type == event_type


class TestGetEvents:

    def test_returns_events_for_run(self, db, run):
        EventService.create_event(
            db=db, run_id=str(run.id),
            event_type="USER_INPUT", name="q1"
        )
        EventService.create_event(
            db=db, run_id=str(run.id),
            event_type="OUTPUT", name="a1"
        )

        events = EventService.get_events(db=db, run_id=str(run.id))
        assert len(events) == 2

    def test_returns_empty_for_unknown_run(self, db):
        events = EventService.get_events(
            db=db,
            run_id="00000000-0000-0000-0000-000000000000"
        )
        assert len(events) == 0

    def test_returns_empty_for_invalid_uuid(self, db):
        events = EventService.get_events(
            db=db,
            run_id="not-a-valid-uuid"
        )
        assert len(events) == 0

    def test_events_ordered_by_timestamp(self, db, run):
        EventService.create_event(
            db=db, run_id=str(run.id),
            event_type="USER_INPUT", name="first"
        )
        EventService.create_event(
            db=db, run_id=str(run.id),
            event_type="LLM_CALL", name="second"
        )
        EventService.create_event(
            db=db, run_id=str(run.id),
            event_type="OUTPUT", name="third"
        )

        events = EventService.get_events(db=db, run_id=str(run.id))
        timestamps = [e.timestamp for e in events]
        assert timestamps == sorted(timestamps)