"""
Security utilities — JWT tokens + password hashing + API key generation
"""

import secrets
import string
import hashlib
from datetime import datetime, timedelta
from typing import Optional

from jose import JWTError, jwt
from passlib.context import CryptContext

from app.config import SECRET_KEY

# ── Password hashing ──────────────────────────────
# Use pbkdf2_sha256 – pure Python, no external compiled dependencies
pwd_context = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")


def hash_password(password: str) -> str:
    """Hash a plain password using pbkdf2_sha256."""
    return pwd_context.hash(password)


def verify_password(plain: str, hashed: str) -> bool:
    """Verify a plain password against a pbkdf2_sha256 hash."""
    return pwd_context.verify(plain, hashed)


# ── JWT tokens ────────────────────────────────────

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_HOURS = 24 * 7  # 7 days


def create_access_token(user_id: str) -> str:
    """
    Create a signed JWT access token for a user.

    Args:
        user_id: UUID string of the user

    Returns:
        Signed JWT token string
    """
    expire = datetime.utcnow() + timedelta(hours=ACCESS_TOKEN_EXPIRE_HOURS)
    payload = {
        "sub": user_id,
        "exp": expire,
        "iat": datetime.utcnow(),
        "type": "access",
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def decode_access_token(token: str) -> dict:
    """
    Decode and validate a JWT access token.

    Raises:
        JWTError: if token is invalid or expired
    """
    return jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])


def is_jwt_token(token: str) -> bool:
    """Check if a token looks like a JWT (vs API key)."""
    return token.startswith("eyJ")


# ── API key generation ────────────────────────────

def generate_api_key() -> str:
    """
    Generate a cryptographically secure API key.

    Format: kvq_{48 random URL-safe characters}
    Example: kvq_A3kP9mN2xQ8...
    """
    alphabet = string.ascii_letters + string.digits
    random_part = "".join(secrets.choice(alphabet) for _ in range(48))
    return f"kvq_{random_part}"

def hash_api_key(raw_key: str) -> str:
    """
    Create a SHA-256 hash of an API key.

    Only the hash is stored in the database.
    The original secret is shown to the developer once.
    """
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()