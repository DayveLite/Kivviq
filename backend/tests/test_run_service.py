"""
Tests for RunService — business logic layer.

Tests service methods directly with real database.
"""

import uuid
import pytest
from datetime import datetime, timedelta

from app.db.session import SessionLocal
from app.services.run_service import RunService
from app.models.run import Run

# Unique API key for service layer tests
SERVICE_TEST_KEY = "kvq_test_run_service_layer"


@pytest.fixture
def db():
    """Database session with cleanup after each test."""
    session = SessionLocal()
    yield session
    session.query(Run).filter(Run.api_key == SERVICE_TEST_KEY).delete()
    session.commit()
    session.close()


class TestCreateRun:

    def test_creates_run_with_correct_name(self, db):
        run = RunService.create_run(
            db=db,
            name="test-agent",
            api_key=SERVICE_TEST_KEY
        )
        assert run.name == "test-agent"

    def test_creates_run_with_running_status(self, db):
        run = RunService.create_run(
            db=db,
            name="test-agent",
            api_key=SERVICE_TEST_KEY
        )
        assert run.status == "running"

    def test_creates_run_with_correct_api_key(self, db):
        run = RunService.create_run(
            db=db,
            name="test-agent",
            api_key=SERVICE_TEST_KEY
        )
        assert run.api_key == SERVICE_TEST_KEY

    def test_creates_run_with_metadata(self, db):
        metadata = {"environment": "test", "model": "gpt-4"}
        run = RunService.create_run(
            db=db,
            name="test-agent",
            api_key=SERVICE_TEST_KEY,
            metadata=metadata
        )
        assert run.run_metadata == metadata

    def test_creates_run_with_started_at(self, db):
        run = RunService.create_run(
            db=db,
            name="test-agent",
            api_key=SERVICE_TEST_KEY
        )
        assert run.started_at is not None
        # started_at should be recent
        assert run.started_at > datetime.utcnow() - timedelta(seconds=5)

    def test_creates_run_with_no_ended_at(self, db):
        run = RunService.create_run(
            db=db,
            name="test-agent",
            api_key=SERVICE_TEST_KEY
        )
        assert run.ended_at is None

    def test_creates_run_with_uuid(self, db):
        run = RunService.create_run(
            db=db,
            name="test-agent",
            api_key=SERVICE_TEST_KEY
        )
        assert run.id is not None
        # UUID should be parseable
        str_id = str(run.id)
        parsed = uuid.UUID(str_id)
        assert str(parsed) == str_id

    def test_creates_run_without_metadata(self, db):
        run = RunService.create_run(
            db=db,
            name="test-agent",
            api_key=SERVICE_TEST_KEY
        )
        # Should default to empty dict
        assert run.run_metadata == {}


class TestGetRuns:

    def test_returns_runs_for_api_key(self, db):
        RunService.create_run(db=db, name="agent-1", api_key=SERVICE_TEST_KEY)
        RunService.create_run(db=db, name="agent-2", api_key=SERVICE_TEST_KEY)

        runs = RunService.get_runs(db=db, api_key=SERVICE_TEST_KEY)
        assert len(runs) == 2

    def test_returns_empty_for_unknown_api_key(self, db):
        RunService.create_run(db=db, name="agent-1", api_key=SERVICE_TEST_KEY)

        runs = RunService.get_runs(
            db=db,
            api_key="kvq_unknown_key_xyz"
        )
        assert len(runs) == 0

    def test_orders_by_most_recent_first(self, db):
        run1 = RunService.create_run(
            db=db, name="first", api_key=SERVICE_TEST_KEY
        )
        run2 = RunService.create_run(
            db=db, name="second", api_key=SERVICE_TEST_KEY
        )

        runs = RunService.get_runs(db=db, api_key=SERVICE_TEST_KEY)
        # Most recent first
        assert runs[0].name == "second"
        assert runs[1].name == "first"

    def test_respects_limit(self, db):
        for i in range(5):
            RunService.create_run(
                db=db, name=f"agent-{i}", api_key=SERVICE_TEST_KEY
            )

        runs = RunService.get_runs(db=db, api_key=SERVICE_TEST_KEY, limit=3)
        assert len(runs) == 3

    def test_respects_skip(self, db):
        for i in range(5):
            RunService.create_run(
                db=db, name=f"agent-{i}", api_key=SERVICE_TEST_KEY
            )

        all_runs = RunService.get_runs(db=db, api_key=SERVICE_TEST_KEY)
        skipped_runs = RunService.get_runs(
            db=db, api_key=SERVICE_TEST_KEY, skip=2
        )
        assert len(skipped_runs) == len(all_runs) - 2


class TestCountRuns:

    def test_counts_correctly(self, db):
        RunService.create_run(db=db, name="a", api_key=SERVICE_TEST_KEY)
        RunService.create_run(db=db, name="b", api_key=SERVICE_TEST_KEY)

        count = RunService.count_runs(db=db, api_key=SERVICE_TEST_KEY)
        assert count == 2

    def test_counts_zero_for_unknown_key(self, db):
        count = RunService.count_runs(
            db=db, api_key="kvq_unknown_xyz"
        )
        assert count == 0


class TestGetRun:

    def test_returns_run_by_id(self, db):
        created = RunService.create_run(
            db=db, name="test-agent", api_key=SERVICE_TEST_KEY
        )

        retrieved = RunService.get_run(
            db=db,
            run_id=str(created.id),
            api_key=SERVICE_TEST_KEY
        )
        assert retrieved is not None
        assert str(retrieved.id) == str(created.id)

    def test_returns_none_for_wrong_api_key(self, db):
        created = RunService.create_run(
            db=db, name="test-agent", api_key=SERVICE_TEST_KEY
        )

        retrieved = RunService.get_run(
            db=db,
            run_id=str(created.id),
            api_key="kvq_wrong_key"
        )
        assert retrieved is None

    def test_returns_none_for_nonexistent_id(self, db):
        fake_id = "00000000-0000-0000-0000-000000000000"
        retrieved = RunService.get_run(
            db=db,
            run_id=fake_id,
            api_key=SERVICE_TEST_KEY
        )
        assert retrieved is None

    def test_returns_none_for_invalid_uuid(self, db):
        retrieved = RunService.get_run(
            db=db,
            run_id="not-a-valid-uuid",
            api_key=SERVICE_TEST_KEY
        )
        assert retrieved is None


class TestUpdateRun:

    def test_updates_status_to_success(self, db):
        run = RunService.create_run(
            db=db, name="test-agent", api_key=SERVICE_TEST_KEY
        )

        updated = RunService.update_run(
            db=db,
            run_id=str(run.id),
            api_key=SERVICE_TEST_KEY,
            status="success"
        )
        assert updated.status == "success"

    def test_updates_status_to_error(self, db):
        run = RunService.create_run(
            db=db, name="test-agent", api_key=SERVICE_TEST_KEY
        )

        updated = RunService.update_run(
            db=db,
            run_id=str(run.id),
            api_key=SERVICE_TEST_KEY,
            status="error",
            error_message="Something broke"
        )
        assert updated.status == "error"
        assert updated.error_message == "Something broke"

    def test_sets_ended_at(self, db):
        run = RunService.create_run(
            db=db, name="test-agent", api_key=SERVICE_TEST_KEY
        )
        assert run.ended_at is None

        updated = RunService.update_run(
            db=db,
            run_id=str(run.id),
            api_key=SERVICE_TEST_KEY,
            status="success"
        )
        assert updated.ended_at is not None

    def test_returns_none_for_wrong_api_key(self, db):
        run = RunService.create_run(
            db=db, name="test-agent", api_key=SERVICE_TEST_KEY
        )

        result = RunService.update_run(
            db=db,
            run_id=str(run.id),
            api_key="kvq_wrong_key",
            status="success"
        )
        assert result is None

    def test_returns_none_for_nonexistent_run(self, db):
        result = RunService.update_run(
            db=db,
            run_id="00000000-0000-0000-0000-000000000000",
            api_key=SERVICE_TEST_KEY,
            status="success"
        )
        assert result is None