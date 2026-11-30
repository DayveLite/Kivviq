"""
Private admin endpoint: who has registered, and who is actually sending runs.

Not in the OpenAPI docs and not linked from the UI. Access is limited to the
emails listed in the ADMIN_EMAILS environment variable (comma separated).
Everyone else gets a plain 404, so the route is not discoverable.
"""

import os
from typing import Set

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.models.user import User

router = APIRouter(prefix="/admin", include_in_schema=False)


def _admin_emails() -> Set[str]:
    raw = os.getenv("ADMIN_EMAILS", "")
    return {e.strip().lower() for e in raw.split(",") if e.strip()}


def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.email.lower() not in _admin_emails():
        raise HTTPException(status_code=404, detail="Not found")
    return user


_USERS_SQL = text(
    """
    SELECT u.id::text      AS id,
           u.email         AS email,
           u.is_active     AS is_active,
           u.created_at    AS created_at,
           COUNT(r.id)     AS run_count,
           MAX(r.started_at) AS last_run_at
    FROM users u
    LEFT JOIN api_keys k ON k.user_id = u.id
    LEFT JOIN runs r     ON r.api_key_id = k.id
    GROUP BY u.id, u.email, u.is_active, u.created_at
    ORDER BY u.created_at DESC
    LIMIT :limit
    """
)


@router.get("/users")
def list_users(
    limit: int = 200,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    rows = db.execute(_USERS_SQL, {"limit": max(1, min(limit, 1000))}).mappings().all()
    users = [dict(r) for r in rows]
    return {"total": len(users), "users": users}
