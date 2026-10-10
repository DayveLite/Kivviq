"""
Auth endpoints — register, login, me
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.deps import get_db, get_current_user
from app.models.user import User
from app.schemas.auth import (
    RegisterRequest,
    LoginRequest,
    AuthResponse,
    UserResponse,
)
from app.services.auth_service import AuthService

router = APIRouter()


@router.post("/auth/register", response_model=AuthResponse, status_code=201)
def register(body: RegisterRequest, db: Session = Depends(get_db)):
    """
    Register a new account.
    Automatically creates a default API key.
    Returns JWT token immediately.
    """
    try:
        user, token = AuthService.register(
            db=db,
            email=body.email,
            password=body.password
        )
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e))

    return AuthResponse(
        token=token,
        user=UserResponse.model_validate(user)
    )


@router.post("/auth/login", response_model=AuthResponse)
def login(body: LoginRequest, db: Session = Depends(get_db)):
    """Login with email and password. Returns JWT token."""
    try:
        user, token = AuthService.login(
            db=db,
            email=body.email,
            password=body.password
        )
    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e))

    return AuthResponse(
        token=token,
        user=UserResponse.model_validate(user)
    )


@router.get("/auth/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    """Get current authenticated user's profile."""
    return UserResponse.model_validate(current_user)