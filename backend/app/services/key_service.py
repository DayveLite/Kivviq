"""
API key service — key generation, listing, revocation
"""

from typing import List, Optional
from datetime import datetime
from sqlalchemy.orm import Session

from app.models.api_key import APIKey
from app.models.user import User
from app.core.security import generate_api_key


class KeyService:

    @staticmethod
    def create_key(
        db: Session,
        user: User,
        name: str = "Default"
    ) -> APIKey:
        """Generate a new API key for a user."""
        key = APIKey(
            user_id=user.id,
            key=generate_api_key(),
            name=name,
            is_active=True
        )
        db.add(key)
        db.commit()
        db.refresh(key)
        return key

    @staticmethod
    def list_keys(db: Session, user: User) -> List[APIKey]:
        """List all API keys for a user."""
        return (
            db.query(APIKey)
            .filter(
                APIKey.user_id == user.id,
                APIKey.is_active == True
            )
            .order_by(APIKey.created_at.desc())
            .all()
        )

    @staticmethod
    def revoke_key(
        db: Session,
        key_id: str,
        user: User
    ) -> bool:
        """
        Revoke an API key.
        Returns True if revoked, False if not found.
        """
        import uuid
        try:
            kid = uuid.UUID(key_id)
        except ValueError:
            return False

        key = db.query(APIKey).filter(
            APIKey.id == kid,
            APIKey.user_id == user.id
        ).first()

        if not key:
            return False

        key.is_active = False
        db.commit()
        return True

    @staticmethod
    def validate_api_key(
        db: Session,
        raw_key: str
    ) -> Optional[APIKey]:
        """
        Validate an API key string against the database.
        Updates last_used_at on success.
        """
        record = db.query(APIKey).filter(
            APIKey.key == raw_key,
            APIKey.is_active == True
        ).first()

        if record:
            record.last_used_at = datetime.utcnow()
            db.commit()

        return record