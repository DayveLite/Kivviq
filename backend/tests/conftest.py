
"""
Pytest configuration and shared fixtures.
"""

import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.db.session import SessionLocal
from app.models.user import User
from app.models.api_key import APIKey
from app.models.run import Run
from app.core.security import hash_api_key
from app.core.security import hash_api_key, create_access_token

TEST_API_KEY = "kvq_test_phase2_testing"
AUTH_HEADERS = {"Authorization": f"Bearer {TEST_API_KEY}"}


@pytest.fixture(scope="module")
def client() -> TestClient:
    return TestClient(app)


@pytest.fixture(autouse=True)
def cleanup():
    """
    Create a test user and hashed API key for each test.
    Remove only records created by that test.
    """

    db = SessionLocal()

    test_user = User(
        email=f"test-{uuid.uuid4()}@kivviq.local",
        password_hash="test-password-hash",
        is_active=True,
    )

    db.add(test_user)
    db.flush()

    test_key = APIKey(
        user_id=test_user.id,
        key=None,
        key_hash=hash_api_key(TEST_API_KEY),
        key_prefix=TEST_API_KEY[:12],
        name="Test API Key",
        is_active=True,
    )

    db.add(test_key)
    db.commit()

    try:
        yield test_key
    finally:
        try:
            # Delete runs first because they reference API keys.
            runs = (
                db.query(Run)
                .filter(Run.api_key_id == test_key.id)
                .all()
            )

            for run in runs:
                db.delete(run)

            db.flush()

            db.delete(test_key)
            db.delete(test_user)
            db.commit()

        except Exception:
            db.rollback()
            raise

        finally:
            db.close()

@pytest.fixture
def test_api_key_id(cleanup):
    """Return the UUID of the API key created for this test."""
    return cleanup.id

@pytest.fixture
def dashboard_headers(cleanup):
    token = create_access_token(str(cleanup.user_id))
    return {"Authorization": f"Bearer {token}"}
