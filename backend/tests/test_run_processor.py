"""
Tests for run_processor — transforms DB data into timeline response.
"""

import pytest
from datetime import datetime, timedelta
from fastapi.testclient import TestClient

from app.main import app
from app.db.session import SessionLocal
from app.models.run import Run
from app.services.run_service import RunService
from app.services.event_service import EventService
from app.processors.run_processor import process_run

PROCESSOR_TEST_KEY = "kvq_test_processor_layer"
AUTH_HEADERS = {"Authorization": f"Bearer {PROCESSOR_TEST_KEY}"}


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
def client():
    return TestClient(app)


class TestProcessRun:

    def test_returns_run_id(self, db):
        run = RunService.create_run(
            db=db, name="test-agent", api_key_id=db.api_key_id
        )
        result = process_run(run)
        assert result["id"] == str(run.id)

    def test_returns_run_name(self, db):
        run = RunService.create_run(
            db=db, name="my-agent", api_key_id=db.api_key_id
        )
        result = process_run(run)
        assert result["name"] == "my-agent"

    def test_returns_run_status(self, db):
        run = RunService.create_run(
            db=db, name="test-agent", api_key_id=db.api_key_id
        )
        result = process_run(run)
        assert result["status"] == "running"

    def test_returns_empty_events_for_new_run(self, db):
        run = RunService.create_run(
            db=db, name="test-agent", api_key_id=db.api_key_id
        )
        result = process_run(run)
        assert result["events"] == []

    def test_returns_summary_with_zero_counts(self, db):
        run = RunService.create_run(
            db=db, name="test-agent", api_key_id=db.api_key_id
        )
        result = process_run(run)
        summary = result["summary"]
        assert summary["total_events"] == 0
        assert summary["llm_calls"] == 0
        assert summary["tool_calls"] == 0
        assert summary["errors"] == 0

    def test_counts_llm_calls_in_summary(self, db):
        run = RunService.create_run(
            db=db, name="test-agent", api_key_id=db.api_key_id
        )
        EventService.create_event(
            db=db, run_id=str(run.id),
            event_type="LLM_CALL", name="call1"
        )
        EventService.create_event(
            db=db, run_id=str(run.id),
            event_type="LLM_CALL", name="call2"
        )
        db.refresh(run)

        result = process_run(run)
        assert result["summary"]["llm_calls"] == 2
        assert result["summary"]["total_events"] == 2

    def test_counts_tool_calls_in_summary(self, db):
        run = RunService.create_run(
            db=db, name="test-agent", api_key_id=db.api_key_id
        )
        EventService.create_event(
            db=db, run_id=str(run.id),
            event_type="TOOL_CALL", name="tool1"
        )
        db.refresh(run)

        result = process_run(run)
        assert result["summary"]["tool_calls"] == 1

    def test_counts_errors_in_summary(self, db):
        run = RunService.create_run(
            db=db, name="test-agent", api_key_id=db.api_key_id
        )
        EventService.create_event(
            db=db, run_id=str(run.id),
            event_type="ERROR", name="an_error"
        )
        db.refresh(run)

        result = process_run(run)
        assert result["summary"]["errors"] == 1

    def test_events_in_correct_order(self, db):
        run = RunService.create_run(
            db=db, name="test-agent", api_key_id=db.api_key_id
        )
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
        db.refresh(run)

        result = process_run(run)
        events = result["events"]
        assert len(events) == 3
        assert events[0]["type"] == "USER_INPUT"
        assert events[1]["type"] == "LLM_CALL"
        assert events[2]["type"] == "OUTPUT"

    def test_calculates_duration_ms(self, db):
        run = RunService.create_run(
            db=db, name="test-agent", api_key_id=db.api_key_id
        )
        # Update with ended_at
        RunService.update_run(
            db=db,
            run_id=str(run.id),
            api_key_id=db.api_key_id,
            status="success"
        )
        db.refresh(run)

        result = process_run(run)
        assert result["summary"]["duration_ms"] is not None
        assert result["summary"]["duration_ms"] >= 0

    def test_duration_none_when_not_ended(self, db):
        run = RunService.create_run(
            db=db, name="test-agent", api_key_id=db.api_key_id
        )
        result = process_run(run)
        assert result["summary"]["duration_ms"] is None

    def test_event_payload_included(self, db):
        run = RunService.create_run(
            db=db, name="test-agent", api_key_id=db.api_key_id
        )
        payload = {"model": "gpt-4", "tokens_in": 100}
        EventService.create_event(
            db=db, run_id=str(run.id),
            event_type="LLM_CALL", name="call",
            payload=payload
        )
        db.refresh(run)

        result = process_run(run)
        assert result["events"][0]["payload"] == payload

    def test_event_has_id_as_string(self, db):
        run = RunService.create_run(
            db=db, name="test-agent", api_key_id=db.api_key_id
        )
        EventService.create_event(
            db=db, run_id=str(run.id),
            event_type="OUTPUT", name="response"
        )
        db.refresh(run)

        result = process_run(run)
        # ID should be a string (UUID)
        assert isinstance(result["events"][0]["id"], str)