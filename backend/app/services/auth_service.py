
"""
Auth service — registration, login, and user management.
"""

import uuid
from typing import Optional, Tuple

from sqlalchemy.orm import Session

from app.models.user import User
from app.core.security import (
    hash_password,
    verify_password,
    create_access_token,
)


class AuthService:

    @staticmethod
    def register(
        db: Session,
        email: str,
        password: str,
    ) -> Tuple[User, str]:
        """
        Register a new user.

        Returns (user, token).
        API keys are generated separately from the dashboard.
        """

        clean_email = email.lower().strip()

        existing = (
            db.query(User)
            .filter(User.email == clean_email)
            .first()
        )

        if existing:
            raise ValueError(
                "An account with this email already exists"
            )

        user = User(
            email=clean_email,
            password_hash=hash_password(password),
            is_active=True,
        )

        try:
            db.add(user)
            db.commit()
            db.refresh(user)
        except Exception:
            db.rollback()
            raise

        token = create_access_token(str(user.id))

        return user, token

    @staticmethod
    def login(
        db: Session,
        email: str,
        password: str,
    ) -> Tuple[User, str]:
        """Authenticate a user and return (user, token)."""

        user = (
            db.query(User)
            .filter(User.email == email.lower().strip())
            .first()
        )

        if not user:
            raise ValueError("Invalid email or password")

        if not verify_password(password, user.password_hash):
            raise ValueError("Invalid email or password")

        if not user.is_active:
            raise ValueError("Account is disabled")

        token = create_access_token(str(user.id))

        return user, token

    @staticmethod
    def get_user_by_id(
        db: Session,
        user_id: str,
    ) -> Optional[User]:
        """Get a user by UUID."""

        try:
            uid = uuid.UUID(str(user_id))
        except (ValueError, TypeError):
            return None

        return (
            db.query(User)
            .filter(User.id == uid)
            .first()
        )
