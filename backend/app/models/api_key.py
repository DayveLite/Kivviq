
import uuid
from datetime import datetime

from sqlalchemy import Column, String, Boolean, DateTime, ForeignKey
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship

from app.db.base import Base


class APIKey(Base):
    __tablename__ = "api_keys"

    id = Column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        nullable=False,
    )

    user_id = Column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    # Legacy plaintext column: retained temporarily for compatibility.
    # New API keys will leave this column NULL.
    key = Column(
        String(255),
        unique=True,
        nullable=True,
        index=True,
    )

    # SHA-256 hash of the API key secret.
    key_hash = Column(
        String(64),
        unique=True,
        nullable=False,
        index=True,
    )

    # Short, non-secret prefix displayed in the dashboard.
    key_prefix = Column(
        String(12),
        nullable=False,
    )

    name = Column(
        String(100),
        nullable=False,
        default="Default",
    )

    is_active = Column(
        Boolean,
        default=True,
        nullable=False,
    )

    created_at = Column(
        DateTime,
        default=datetime.utcnow,
        nullable=False,
    )

    last_used_at = Column(
        DateTime,
        nullable=True,
    )

    user = relationship(
        "User",
        back_populates="api_keys",
    )
