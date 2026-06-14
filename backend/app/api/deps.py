"""
FastAPI dependency injection
"""

from fastapi import Header, HTTPException
from app.db.session import get_db


def get_api_key(authorization: str = Header(...)) -> str:
    """
    Extract and validate API key from Authorization header.
    Expected format: Bearer kvq_xxxxx
    """
    if not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=401,
            detail="Invalid authorization format. Use: Bearer <api_key>"
        )

    api_key = authorization.replace("Bearer ", "").strip()

    if not api_key:
        raise HTTPException(
            status_code=401,
            detail="API key cannot be empty"
        )

    return api_key


__all__ = ["get_db", "get_api_key"]