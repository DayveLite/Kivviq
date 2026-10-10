"""
Run service — business logic for runs
"""

import uuid
from datetime import datetime
from typing import Optional, List

from sqlalchemy.orm import Session

from app.models.run import Run


class RunService:

    @staticmethod
    def create_run(
        db: Session,
        name: str,
        api_key: str,
        metadata: Optional[dict] = None
    ) -> Run:
        run = Run(
            id=uuid.uuid4(),
            name=name,
            api_key=api_key,
            status="running",
            run_metadata=metadata or {},
            started_at=datetime.utcnow(),
            created_at=datetime.utcnow()
        )
        db.add(run)
        db.commit()
        db.refresh(run)
        return run

    @staticmethod
    def get_runs(
        db: Session,
        api_key: str,
        skip: int = 0,
        limit: int = 50
    ) -> List[Run]:
        return (
            db.query(Run)
            .filter(Run.api_key == api_key)
            .order_by(Run.created_at.desc())
            .offset(skip)
            .limit(limit)
            .all()
        )

    @staticmethod
    def get_runs_by_keys(
        db: Session,
        api_keys: List[str],
        skip: int = 0,
        limit: int = 50
    ) -> List[Run]:
        """List runs matching any of the given API keys."""
        if not api_keys:
            return []
        return (
            db.query(Run)
            .filter(Run.api_key.in_(api_keys))
            .order_by(Run.created_at.desc())
            .offset(skip)
            .limit(limit)
            .all()
        )

    @staticmethod
    def count_runs_by_keys(db: Session, api_keys: List[str]) -> int:
        if not api_keys:
            return 0
        return db.query(Run).filter(Run.api_key.in_(api_keys)).count()

    @staticmethod
    def count_runs(db: Session, api_key: str) -> int:
        return db.query(Run).filter(Run.api_key == api_key).count()

    @staticmethod
    def get_run(
        db: Session,
        run_id: str,
        api_key: str
    ) -> Optional[Run]:
        try:
            run_uuid = uuid.UUID(str(run_id))
        except ValueError:
            return None
        return (
            db.query(Run)
            .filter(Run.id == run_uuid, Run.api_key == api_key)
            .first()
        )

    @staticmethod
    def get_run_by_keys(
        db: Session,
        run_id: str,
        api_keys: List[str]
    ) -> Optional[Run]:
        """Get a single run belonging to any of the given API keys."""
        try:
            run_uuid = uuid.UUID(str(run_id))
        except ValueError:
            return None
        if not api_keys:
            return None
        return (
            db.query(Run)
            .filter(Run.id == run_uuid, Run.api_key.in_(api_keys))
            .first()
        )

    @staticmethod
    def update_run(
        db: Session,
        run_id: str,
        api_key: str,
        status: str,
        error_message: Optional[str] = None
    ) -> Optional[Run]:
        try:
            run_uuid = uuid.UUID(str(run_id))
        except ValueError:
            return None

        run = (
            db.query(Run)
            .filter(Run.id == run_uuid, Run.api_key == api_key)
            .first()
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
        api_keys: List[str],
        status: str,
        error_message: Optional[str] = None
    ) -> Optional[Run]:
        try:
            run_uuid = uuid.UUID(str(run_id))
        except ValueError:
            return None
        if not api_keys:
            return None

        run = (
            db.query(Run)
            .filter(Run.id == run_uuid, Run.api_key.in_(api_keys))
            .first()
        )
        if not run:
            return None

        run.status = status
        run.ended_at = datetime.utcnow()
        run.error_message = error_message
        db.commit()
        db.refresh(run)
        return run