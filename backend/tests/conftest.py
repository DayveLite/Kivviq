"""
Pytest configuration and shared fixtures
"""

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.db.session import SessionLocal
from app.models.run import Run

# Test API key — clearly identifiable as test data
TEST_API_KEY = "kvq_test_phase2_testing"
AUTH_HEADERS = {"Authorization": f"Bearer {TEST_API_KEY}"}


@pytest.fixture(scope="module")
def client() -> TestClient:
    return TestClient(app)


@pytest.fixture(autouse=True)
def cleanup():
    """
    Clean up test data after every test.
    Creates its own session to avoid scope mismatch.
    Cascade delete removes events automatically.
    """
    yield
    db = SessionLocal()
    try:
        db.query(Run).filter(Run.api_key == TEST_API_KEY).delete()
        db.commit()
    finally:
        db.close()