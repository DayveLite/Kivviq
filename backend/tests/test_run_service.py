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
def db(test_api_key_id):
    """Database session with cleanup after each test."""
    session = SessionLocal()
    session.api_key_id = test_api_key_id

    yield session
    session.query(Run).filter(
        Run.api_key_id == test_api_key_id
    ).delete(synchronize_session=False)

    session.commit()
    session.close()


class TestCreateRun:

    def test_creates_run_with_correct_name(self, db):
        run = RunService.create_run(
            db=db,
            name="test-agent",
            api_key_id=db.api_key_id
        )
        assert run.name == "test-agent"

    def test_creates_run_with_running_status(self, db):
        run = RunService.create_run(
            db=db,
            name="test-agent",
            api_key_id=db.api_key_id
        )
        assert run.status == "running"

    def test_creates_run_with_correct_api_key(self, db):
        run = RunService.create_run(
            db=db,
            name="test-agent",
            api_key_id=db.api_key_id
        )
        assert run.api_key_id == db.api_key_id
        assert run.api_key is None

    def test_creates_run_with_metadata(self, db):
        metadata = {"environment": "test", "model": "gpt-4"}
        run = RunService.create_run(
            db=db,
            name="test-agent",
            api_key_id=db.api_key_id,
            metadata=metadata
        )
        assert run.run_metadata == metadata

    def test_creates_run_with_started_at(self, db):
        run = RunService.create_run(
            db=db,
            name="test-agent",
            api_key_id=db.api_key_id
        )
        assert run.started_at is not None
        # started_at should be recent
        assert run.started_at > datetime.utcnow() - timedelta(seconds=5)

    def test_creates_run_with_no_ended_at(self, db):
        run = RunService.create_run(
            db=db,
            name="test-agent",
            api_key_id=db.api_key_id
        )
        assert run.ended_at is None

    def test_creates_run_with_uuid(self, db):
        run = RunService.create_run(
            db=db,
            name="test-agent",
            api_key_id=db.api_key_id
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
            api_key_id=db.api_key_id
        )
        # Should default to empty dict
        assert run.run_metadata == {}


class TestGetRuns:

    def test_returns_runs_for_api_key(self, db):
        RunService.create_run(db=db, name="agent-1", api_key_id=db.api_key_id)
        RunService.create_run(db=db, name="agent-2", api_key_id=db.api_key_id)

        runs = RunService.get_runs(db=db, api_key_id=db.api_key_id)
        assert len(runs) == 2

    def test_returns_empty_for_unknown_api_key(self, db):
        RunService.create_run(db=db, name="agent-1", api_key_id=db.api_key_id)

        runs = RunService.get_runs(
            db=db,
            api_key_id=uuid.uuid4()  # Random UUID not associated with any run
        )
        assert len(runs) == 0

    def test_orders_by_most_recent_first(self, db):
        run1 = RunService.create_run(
            db=db, name="first", api_key_id=db.api_key_id
        )
        run2 = RunService.create_run(
            db=db, name="second", api_key_id=db.api_key_id
        )

        runs = RunService.get_runs(db=db, api_key_id=db.api_key_id)
        # Most recent first
        assert runs[0].name == "second"
        assert runs[1].name == "first"

    def test_respects_limit(self, db):
        for i in range(5):
            RunService.create_run(
                db=db, name=f"agent-{i}", api_key_id=db.api_key_id
            )

        runs = RunService.get_runs(db=db, api_key_id=db.api_key_id, limit=3)
        assert len(runs) == 3

    def test_respects_skip(self, db):
        for i in range(5):
            RunService.create_run(
                db=db, name=f"agent-{i}", api_key_id=db.api_key_id
            )

        all_runs = RunService.get_runs(db=db, api_key_id=db.api_key_id)
        skipped_runs = RunService.get_runs(
            db=db, api_key_id=db.api_key_id, skip=2
        )
        assert len(skipped_runs) == len(all_runs) - 2


class TestCountRuns:

    def test_counts_correctly(self, db):
        RunService.create_run(db=db, name="a", api_key_id=db.api_key_id)
        RunService.create_run(db=db, name="b", api_key_id=db.api_key_id)

        count = RunService.count_runs(db=db, api_key_id=db.api_key_id)
        assert count == 2

    def test_counts_zero_for_unknown_key(self, db):
        count = RunService.count_runs(
            db=db, api_key_id=uuid.uuid4()  # Random UUID not associated with any run
        )
        assert count == 0


class TestGetRun:

    def test_returns_run_by_id(self, db):
        created = RunService.create_run(
            db=db, name="test-agent", api_key_id=db.api_key_id
        )

        retrieved = RunService.get_run(
            db=db,
            run_id=str(created.id),
            api_key_id=db.api_key_id
        )
        assert retrieved is not None
        assert str(retrieved.id) == str(created.id)

    def test_returns_none_for_wrong_api_key(self, db):
        created = RunService.create_run(
            db=db, name="test-agent", api_key_id=db.api_key_id
        )

        retrieved = RunService.get_run(
            db=db,
            run_id=str(created.id),
            api_key_id=uuid.uuid4()
        )
        assert retrieved is None

    def test_returns_none_for_nonexistent_id(self, db):
        fake_id = "00000000-0000-0000-0000-000000000000"
        retrieved = RunService.get_run(
            db=db,
            run_id=fake_id,
            api_key_id=db.api_key_id
        )
        assert retrieved is None

    def test_returns_none_for_invalid_uuid(self, db):
        retrieved = RunService.get_run(
            db=db,
            run_id="not-a-valid-uuid",
            api_key_id=db.api_key_id
        )
        assert retrieved is None


class TestUpdateRun:

    def test_updates_status_to_success(self, db):
        run = RunService.create_run(
            db=db, name="test-agent", api_key_id=db.api_key_id
        )

        updated = RunService.update_run(
            db=db,
            run_id=str(run.id),
            api_key_id=db.api_key_id,
            status="success"
        )
        assert updated.status == "success"

    def test_updates_status_to_error(self, db):
        run = RunService.create_run(
            db=db, name="test-agent", api_key_id=db.api_key_id
        )

        updated = RunService.update_run(
            db=db,
            run_id=str(run.id),
            api_key_id=db.api_key_id,
            status="error",
            error_message="Something broke"
        )
        assert updated.status == "error"
        assert updated.error_message == "Something broke"

    def test_sets_ended_at(self, db):
        run = RunService.create_run(
            db=db, name="test-agent", api_key_id=db.api_key_id
        )
        assert run.ended_at is None

        updated = RunService.update_run(
            db=db,
            run_id=str(run.id),
            api_key_id=db.api_key_id,
            status="success"
        )
        assert updated.ended_at is not None

    def test_returns_none_for_wrong_api_key(self, db):
        run = RunService.create_run(
            db=db, name="test-agent", api_key_id=db.api_key_id
        )

        result = RunService.update_run(
            db=db,
            run_id=str(run.id),
            api_key_id=uuid.uuid4(),  # Random UUID not associated with the run
            status="success"
        )
        assert result is None

    def test_returns_none_for_nonexistent_run(self, db):
        result = RunService.update_run(
            db=db,
            run_id="00000000-0000-0000-0000-000000000000",
            api_key_id=db.api_key_id,
            status="success"
        )
        assert result is None
