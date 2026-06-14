"""
Run model — represents one agent execution
"""

import uuid
from datetime import datetime
from sqlalchemy import Column, String, DateTime, Text, Enum as SAEnum
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from app.db.base import Base


class Run(Base):
    __tablename__ = "runs"

    id = Column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        nullable=False
    )

    api_key = Column(
        String(255),
        nullable=False,
        index=True
    )

    name = Column(
        String(255),
        nullable=False
    )

    status = Column(
        SAEnum("running", "success", "error", name="run_status_enum"),
        nullable=False,
        default="running"
    )

    # Named run_metadata in Python to avoid conflict with SQLAlchemy's Base.metadata
    # Maps to column named "metadata" in the database
    run_metadata = Column(
        "metadata",
        JSONB,
        nullable=True,
        default=dict
    )

    started_at = Column(
        DateTime,
        nullable=False,
        default=datetime.utcnow
    )

    ended_at = Column(
        DateTime,
        nullable=True
    )

    error_message = Column(
        Text,
        nullable=True
    )

    created_at = Column(
        DateTime,
        nullable=False,
        default=datetime.utcnow
    )

    # Relationship to events
    events = relationship(
        "Event",
        back_populates="run",
        cascade="all, delete-orphan",
        order_by="Event.timestamp"
    )

    def __repr__(self):
        return f"<Run id={self.id} name={self.name} status={self.status}>"