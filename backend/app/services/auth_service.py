"""
Auth service — registration, login, user management
"""

from typing import Optional
from sqlalchemy.orm import Session

from app.models.user import User
from app.models.api_key import APIKey
from app.core.security import (
    hash_password,
    verify_password,
    create_access_token,
    generate_api_key,
)


class AuthService:

    @staticmethod
    def register(
        db: Session,
        email: str,
        password: str
    ) -> tuple[User, str]:
        """
        Register a new user.

        Returns (user, token) tuple.
        Raises ValueError if email already exists.
        """
        existing = db.query(User).filter(User.email == email).first()
        if existing:
            raise ValueError("An account with this email already exists")

        # Create user
        user = User(
            email=email.lower().strip(),
            password_hash=hash_password(password),
            is_active=True
        )
        db.add(user)
        db.flush()  # Get user.id without committing

        # Create default API key for this user
        default_key = APIKey(
            user_id=user.id,
            key=generate_api_key(),
            name="Default",
            is_active=True
        )
        db.add(default_key)
        db.commit()
        db.refresh(user)

        # Generate JWT
        token = create_access_token(str(user.id))

        return user, token

    @staticmethod
    def login(
        db: Session,
        email: str,
        password: str
    ) -> tuple[User, str]:
        """
        Authenticate a user.

        Returns (user, token) tuple.
        Raises ValueError if credentials are invalid.
        """
        user = db.query(User).filter(
            User.email == email.lower().strip()
        ).first()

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
        user_id: str
    ) -> Optional[User]:
        """Get a user by ID."""
        import uuid
        try:
            uid = uuid.UUID(user_id)
        except ValueError:
            return None
        return db.query(User).filter(User.id == uid).first()