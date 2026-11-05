
"""
Run service — business logic for runs.
"""

import uuid
from datetime import datetime, timedelta
from typing import Optional, List
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.run import Run


class RunService:

    @staticmethod
    def create_run(
        db: Session,
        name: str,
        api_key_id: UUID,
        metadata: Optional[dict] = None,
    ) -> Run:
        """Create a run linked to an API key without storing its secret."""

        now = datetime.utcnow()
        created_at = now

        # Ensure sequential runs for the same API key have
        # distinct creation timestamps, even within one microsecond.
        latest_run = (
            db.query(Run)
            .filter(Run.api_key_id == api_key_id)
            .order_by(Run.created_at.desc())
            .first()
        )

        if latest_run and created_at <= latest_run.created_at:
            created_at = latest_run.created_at + timedelta(microseconds=1)

        run = Run(
            id=uuid.uuid4(),
            name=name,
            api_key=None,
            api_key_id=api_key_id,
            status="running",
            run_metadata=metadata or {},
            started_at=now,
            created_at=created_at,
        )

        try:
            db.add(run)
            db.commit()
            db.refresh(run)
        except Exception:
            db.rollback()
            raise

        return run

    @staticmethod
    def get_runs(
        db: Session,
        api_key_id: UUID,
        skip: int = 0,
        limit: int = 50,
    ) -> List[Run]:
        return (
            db.query(Run)
            .filter(Run.api_key_id == api_key_id)
            .order_by(Run.created_at.desc())
            .offset(skip)
            .limit(limit)
            .all()
        )

    @staticmethod
    def get_runs_by_keys(
        db: Session,
        api_keys: List[UUID],
        skip: int = 0,
        limit: int = 50,
    ) -> List[Run]:
        """List runs belonging to any of the authorized API keys."""

        if not api_keys:
            return []

        return (
            db.query(Run)
            .filter(Run.api_key_id.in_(api_keys))
            .order_by(Run.created_at.desc())
            .offset(skip)
            .limit(limit)
            .all()
        )

    @staticmethod
    def count_runs_by_keys(
        db: Session,
        api_keys: List[UUID],
    ) -> int:
        if not api_keys:
            return 0

        return (
            db.query(Run)
            .filter(Run.api_key_id.in_(api_keys))
            .count()
        )

    @staticmethod
    def count_runs(
        db: Session,
        api_key_id: UUID,
    ) -> int:
        return (
            db.query(Run)
            .filter(Run.api_key_id == api_key_id)
            .count()
        )

    @staticmethod
    def get_run(
        db: Session,
        run_id: str,
        api_key_id: UUID,
    ) -> Optional[Run]:
        try:
            run_uuid = uuid.UUID(str(run_id))
        except (ValueError, TypeError):
            return None

        return (
            db.query(Run)
            .filter(
                Run.id == run_uuid,
                Run.api_key_id == api_key_id,
            )
            .first()
        )

    @staticmethod
    def get_run_by_keys(
        db: Session,
        run_id: str,
        api_keys: List[UUID],
    ) -> Optional[Run]:
        """Get a run belonging to any authorized API key."""

        try:
            run_uuid = uuid.UUID(str(run_id))
        except (ValueError, TypeError):
            return None

        if not api_keys:
            return None

        return (
            db.query(Run)
            .filter(
                Run.id == run_uuid,
                Run.api_key_id.in_(api_keys),
            )
            .first()
        )

    @staticmethod
    def update_run(
        db: Session,
        run_id: str,
        api_key_id: UUID,
        status: str,
        error_message: Optional[str] = None,
    ) -> Optional[Run]:
        run = RunService.get_run(
            db=db,
            run_id=run_id,
            api_key_id=api_key_id,
        )

        if not run:
            return None

        run.status = status
        run.ended_at = datetime.utcnow()
        run.error_message = error_message

        db.commit()
        db.refresh(run)

        return run

    @staticmethod
    def update_run_by_keys(
        db: Session,
        run_id: str,
        api_keys: List[UUID],
        status: str,
        error_message: Optional[str] = None,
    ) -> Optional[Run]:
        run = RunService.get_run_by_keys(
            db=db,
            run_id=run_id,
            api_keys=api_keys,
        )

        if not run:
            return None

        run.status = status
        run.ended_at = datetime.utcnow()
        run.error_message = error_message

        db.commit()
        db.refresh(run)

        return run
