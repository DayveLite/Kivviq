"""
Event model — represents one step inside a Run
"""

import uuid
from datetime import datetime
from sqlalchemy import Column, String, DateTime, ForeignKey, Enum as SAEnum
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from app.db.base import Base


class Event(Base):
    __tablename__ = "events"

    id = Column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        nullable=False
    )

    run_id = Column(
        UUID(as_uuid=True),
        ForeignKey("runs.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    type = Column(
        SAEnum(
            "LLM_CALL",
            "TOOL_CALL",
            "USER_INPUT",
            "OUTPUT",
            "ERROR",
            name="event_type_enum"
        ),
        nullable=False
    )

    name = Column(
        String(255),
        nullable=False
    )

    payload = Column(
        JSONB,
        nullable=True,
        default=dict
    )

    timestamp = Column(
        DateTime,
        nullable=False,
        default=datetime.utcnow,
        index=True
    )

    # Relationship back to Run
    run = relationship(
        "Run",
        back_populates="events"
    )

    def __repr__(self):
        return f"<Event id={self.id} type={self.type} name={self.name}>"