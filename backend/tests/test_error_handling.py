
"""
Tests for error handling and security boundaries across API endpoints.
"""

import pytest
from fastapi.testclient import TestClient

from tests.conftest import AUTH_HEADERS
from app.db.session import SessionLocal
from app.models.api_key import APIKey
from app.core.security import hash_api_key


class TestAuthErrors:

    def test_missing_auth_header_returns_422(self, client: TestClient):
        response = client.post("/api/v1/runs", json={"name": "test"})
        assert response.status_code == 422

    def test_invalid_auth_format_returns_401(self, client: TestClient):
        response = client.post(
            "/api/v1/runs",
            json={"name": "test"},
            headers={"Authorization": "NotBearer token"},
        )
        assert response.status_code == 401

    def test_empty_bearer_token_returns_401(self, client: TestClient):
        response = client.post(
            "/api/v1/runs",
            json={"name": "test"},
            headers={"Authorization": "Bearer "},
        )
        assert response.status_code == 401

    def test_valid_auth_passes(self, client: TestClient):
        response = client.post(
            "/api/v1/runs",
            json={"name": "test"},
            headers=AUTH_HEADERS,
        )
        assert response.status_code == 201


class TestRunNotFound:

    def test_get_nonexistent_run_returns_404(self, client: TestClient):
        fake_id = "00000000-0000-0000-0000-000000000000"
        response = client.get(
            f"/api/v1/runs/{fake_id}",
            headers=AUTH_HEADERS,
        )
        assert response.status_code == 404

    def test_get_run_invalid_uuid_returns_404(self, client: TestClient):
        response = client.get(
            "/api/v1/runs/not-a-valid-uuid",
            headers=AUTH_HEADERS,
        )
        assert response.status_code == 404

    def test_patch_nonexistent_run_returns_404(self, client: TestClient):
        fake_id = "00000000-0000-0000-0000-000000000000"
        response = client.patch(
            f"/api/v1/runs/{fake_id}",
            json={"status": "success"},
            headers=AUTH_HEADERS,
        )
        assert response.status_code == 404

    def test_post_event_on_nonexistent_run_returns_404(
        self, client: TestClient
    ):
        fake_id = "00000000-0000-0000-0000-000000000000"
        response = client.post(
            f"/api/v1/runs/{fake_id}/events",
            json={
                "type": "LLM_CALL",
                "name": "test",
                "payload": {},
            },
            headers=AUTH_HEADERS,
        )
        assert response.status_code == 404


class TestValidationErrors:

    def test_create_run_missing_name_returns_422(self, client: TestClient):
        response = client.post(
            "/api/v1/runs",
            json={"metadata": {"env": "test"}},
            headers=AUTH_HEADERS,
        )
        assert response.status_code == 422

    def test_create_run_empty_body_returns_422(self, client: TestClient):
        response = client.post(
            "/api/v1/runs",
            json={},
            headers=AUTH_HEADERS,
        )
        assert response.status_code == 422

    def test_patch_run_invalid_status_returns_422(self, client: TestClient):
        create = client.post(
            "/api/v1/runs",
            json={"name": "test"},
            headers=AUTH_HEADERS,
        )
        run_id = create.json()["id"]

        response = client.patch(
            f"/api/v1/runs/{run_id}",
            json={"status": "invalid_status"},
            headers=AUTH_HEADERS,
        )
        assert response.status_code == 422

    def test_post_event_invalid_type_returns_422(self, client: TestClient):
        create = client.post(
            "/api/v1/runs",
            json={"name": "test"},
            headers=AUTH_HEADERS,
        )
        run_id = create.json()["id"]

        response = client.post(
            f"/api/v1/runs/{run_id}/events",
            json={
                "type": "INVALID_TYPE",
                "name": "test",
                "payload": {},
            },
            headers=AUTH_HEADERS,
        )
        assert response.status_code == 422

    def test_post_event_missing_type_returns_422(self, client: TestClient):
        create = client.post(
            "/api/v1/runs",
            json={"name": "test"},
            headers=AUTH_HEADERS,
        )
        run_id = create.json()["id"]

        response = client.post(
            f"/api/v1/runs/{run_id}/events",
            json={"name": "test"},
            headers=AUTH_HEADERS,
        )
        assert response.status_code == 422


@pytest.fixture
def different_api_key(cleanup):
    """Create a second valid API key for isolation tests."""
    db = SessionLocal()
    raw_key = "kvq_test_isolation_second_key"

    second_key = APIKey(
        user_id=cleanup.user_id,
        key=None,
        key_hash=hash_api_key(raw_key),
        key_prefix=raw_key[:12],
        name="Isolation Test Key",
        is_active=True,
    )

    db.add(second_key)
    db.commit()

    try:
        yield raw_key
    finally:
        db.delete(second_key)
        db.commit()
        db.close()


class TestAPIKeyIsolation:

    def test_different_api_key_cannot_see_runs(
        self, client: TestClient, different_api_key
    ):
        client.post(
            "/api/v1/runs",
            json={"name": "private-agent"},
            headers=AUTH_HEADERS,
        )

        response = client.get(
            "/api/v1/runs",
            headers={"Authorization": f"Bearer {different_api_key}"},
        )
        assert response.status_code == 200
        assert response.json()["total"] == 0

    def test_different_api_key_cannot_access_specific_run(
        self, client: TestClient, different_api_key
    ):
        create = client.post(
            "/api/v1/runs",
            json={"name": "private-agent"},
            headers=AUTH_HEADERS,
        )
        run_id = create.json()["id"]

        response = client.get(
            f"/api/v1/runs/{run_id}",
            headers={"Authorization": f"Bearer {different_api_key}"},
        )
        assert response.status_code == 404

    def test_different_api_key_cannot_patch_run(
        self, client: TestClient, different_api_key
    ):
        create = client.post(
            "/api/v1/runs",
            json={"name": "private-agent"},
            headers=AUTH_HEADERS,
        )
        run_id = create.json()["id"]

        response = client.patch(
            f"/api/v1/runs/{run_id}",
            json={"status": "success"},
            headers={"Authorization": f"Bearer {different_api_key}"},
        )
        assert response.status_code == 404


class TestErrorResponseFormat:

    def test_404_response_has_detail_field(self, client: TestClient):
        fake_id = "00000000-0000-0000-0000-000000000000"
        response = client.get(
            f"/api/v1/runs/{fake_id}",
            headers=AUTH_HEADERS,
        )
        assert response.status_code == 404
        assert "detail" in response.json()

    def test_422_response_has_detail_field(self, client: TestClient):
        response = client.post(
            "/api/v1/runs",
            json={},
            headers=AUTH_HEADERS,
        )
        assert response.status_code == 422
        assert "detail" in response.json()

    def test_401_response_has_detail_field(self, client: TestClient):
        response = client.post(
            "/api/v1/runs",
            json={"name": "test"},
            headers={"Authorization": "NotBearer token"},
        )
        assert response.status_code == 401
        assert "detail" in response.json()


class TestSecurityBoundaries:

    def test_dashboard_jwt_cannot_create_run(
        self, client: TestClient, dashboard_headers
    ):
        response = client.post(
            "/api/v1/runs",
            json={"name": "jwt-created-run"},
            headers=dashboard_headers,
        )
        assert response.status_code == 401

    def test_dashboard_jwt_cannot_update_run(
        self, client: TestClient, dashboard_headers
    ):
        create = client.post(
            "/api/v1/runs",
            json={"name": "sdk-created-run"},
            headers=AUTH_HEADERS,
        )
        assert create.status_code == 201

        run_id = create.json()["id"]

        response = client.patch(
            f"/api/v1/runs/{run_id}",
            json={"status": "success"},
            headers=dashboard_headers,
        )
        assert response.status_code == 401

    def test_dashboard_jwt_cannot_create_event(
        self, client: TestClient, dashboard_headers
    ):
        create = client.post(
            "/api/v1/runs",
            json={"name": "sdk-created-run"},
            headers=AUTH_HEADERS,
        )
        assert create.status_code == 201

        run_id = create.json()["id"]

        response = client.post(
            f"/api/v1/runs/{run_id}/events",
            json={
                "type": "LLM_CALL",
                "name": "test-event",
                "payload": {},
            },
            headers=dashboard_headers,
        )
        assert response.status_code == 401

    def test_dashboard_can_read_history_after_key_revocation(
        self, client: TestClient, dashboard_headers, cleanup
    ):
        create = client.post(
            "/api/v1/runs",
            json={"name": "historical-run"},
            headers=AUTH_HEADERS,
        )
        assert create.status_code == 201

        run_id = create.json()["id"]

        db = SessionLocal()
        try:
            key = db.query(APIKey).filter(
                APIKey.id == cleanup.id
            ).first()
            key.is_active = False
            db.commit()
        finally:
            db.close()

        list_response = client.get(
            "/api/v1/runs",
            headers=dashboard_headers,
        )
        assert list_response.status_code == 200
        assert list_response.json()["total"] >= 1

        detail_response = client.get(
            f"/api/v1/runs/{run_id}",
            headers=dashboard_headers,
        )
        assert detail_response.status_code == 200

    def test_revoked_sdk_key_cannot_create_run(
        self, client: TestClient, cleanup
    ):
        db = SessionLocal()
        try:
            key = db.query(APIKey).filter(
                APIKey.id == cleanup.id
            ).first()
            key.is_active = False
            db.commit()
        finally:
            db.close()

        response = client.post(
            "/api/v1/runs",
            json={"name": "revoked-key-run"},
            headers=AUTH_HEADERS,
        )
        assert response.status_code == 401

    def test_revoked_sdk_key_cannot_access_run_operations(
        self, client: TestClient, cleanup
    ):
        create = client.post(
            "/api/v1/runs",
            json={"name": "revocation-test"},
            headers=AUTH_HEADERS,
        )
        assert create.status_code == 201
        run_id = create.json()["id"]

        db = SessionLocal()
        try:
            key = db.query(APIKey).filter(
                APIKey.id == cleanup.id
            ).first()
            key.is_active = False
            db.commit()
        finally:
            db.close()

        requests = [
            client.get("/api/v1/runs", headers=AUTH_HEADERS),
            client.get(
                f"/api/v1/runs/{run_id}",
                headers=AUTH_HEADERS,
            ),
            client.patch(
                f"/api/v1/runs/{run_id}",
                json={"status": "success"},
                headers=AUTH_HEADERS,
            ),
            client.post(
                f"/api/v1/runs/{run_id}/events",
                json={
                    "type": "LLM_CALL",
                    "name": "revoked-key-event",
                    "payload": {},
                },
                headers=AUTH_HEADERS,
            ),
        ]

        assert all(response.status_code == 401 for response in requests)
