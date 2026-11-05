
from typing import List, Optional, Tuple
from datetime import datetime
import uuid

from sqlalchemy.orm import Session

from app.models.api_key import APIKey
from app.models.user import User
from app.core.security import generate_api_key, hash_api_key


class KeyService:

    @staticmethod
    def create_key(
        db: Session,
        user: User,
        name: str = "Default",
    ) -> Tuple[APIKey, str]:
        """Create an API key and return its secret once."""

        clean_name = name.strip()

        if not clean_name:
            raise ValueError("API key name cannot be empty.")

        if len(clean_name) > 100:
            raise ValueError("API key name cannot exceed 100 characters.")

        raw_key = generate_api_key()

        key_record = APIKey(
            user_id=user.id,
            key=None,
            key_hash=hash_api_key(raw_key),
            key_prefix=raw_key[:12],
            name=clean_name,
            is_active=True,
        )

        try:
            db.add(key_record)
            db.commit()
            db.refresh(key_record)
        except Exception:
            db.rollback()
            raise

        return key_record, raw_key

    @staticmethod
    def list_keys(
        db: Session,
        user: User,
    ) -> List[APIKey]:
        """List all keys belonging to a user, including revoked keys."""

        return (
            db.query(APIKey)
            .filter(APIKey.user_id == user.id)
            .order_by(APIKey.created_at.desc())
            .all()
        )

    @staticmethod
    def revoke_key(
        db: Session,
        key_id: str,
        user: User,
    ) -> bool:
        """Revoke a key belonging to the specified user."""

        try:
            kid = uuid.UUID(key_id)
        except (ValueError, TypeError):
            return False

        key_record = (
            db.query(APIKey)
            .filter(
                APIKey.id == kid,
                APIKey.user_id == user.id,
            )
            .first()
        )

        if not key_record:
            return False

        if not key_record.is_active:
            return True

        key_record.is_active = False
        db.commit()

        return True

    @staticmethod
    def validate_api_key(
        db: Session,
        raw_key: str,
    ) -> Optional[APIKey]:
        """Validate a raw API key using its SHA-256 hash."""

        if not raw_key:
            return None

        key_hash = hash_api_key(raw_key)

        record = (
            db.query(APIKey)
            .filter(
                APIKey.key_hash == key_hash,
                APIKey.is_active.is_(True),
            )
            .first()
        )

        if record:
            record.last_used_at = datetime.utcnow()
            db.commit()

        return record
