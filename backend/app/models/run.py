
import uuid
from datetime import datetime

from sqlalchemy import (
    Column,
    String,
    DateTime,
    Text,
    Enum as SAEnum,
    ForeignKey,
)
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship

from app.db.base import Base


class Run(Base):
    __tablename__ = "runs"

    id = Column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        nullable=False,
    )

    # Legacy plaintext API-key column. Retained for historical records.
    api_key = Column(
        String(255),
        nullable=True,
        index=True,
    )

    # New relationship to the API key that created this run.
    api_key_id = Column(
        UUID(as_uuid=True),
        ForeignKey("api_keys.id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
    )

    name = Column(
        String(255),
        nullable=False,
    )

    status = Column(
        SAEnum("running", "success", "error", name="run_status_enum"),
        nullable=False,
        default="running",
    )

    run_metadata = Column(
        "metadata",
        JSONB,
        nullable=True,
        default=dict,
    )

    started_at = Column(
        DateTime,
        nullable=False,
        default=datetime.utcnow,
    )

    ended_at = Column(
        DateTime,
        nullable=True,
    )

    error_message = Column(
        Text,
        nullable=True,
    )

    created_at = Column(
        DateTime,
        nullable=False,
        default=datetime.utcnow,
    )

    api_key_record = relationship("APIKey")

    events = relationship(
        "Event",
        back_populates="run",
        cascade="all, delete-orphan",
        order_by="Event.timestamp",
    )
