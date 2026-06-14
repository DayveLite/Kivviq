"""
Tests for error handling across all API endpoints.

Verifies that:
- Missing auth returns 422
- Invalid auth format returns 401
- Non-existent resources return 404
- Invalid UUIDs return 404 (not 500)
- Invalid request bodies return 422
- Invalid event types return 422
- Wrong API key cannot access another key's runs
"""

import pytest
from fastapi.testclient import TestClient
from tests.conftest import AUTH_HEADERS, TEST_API_KEY


class TestAuthErrors:

    def test_missing_auth_header_returns_422(self, client: TestClient):
        """No Authorization header at all"""
        response = client.post(
            "/api/v1/runs",
            json={"name": "test"}
        )
        assert response.status_code == 422

    def test_invalid_auth_format_returns_401(self, client: TestClient):
        """Authorization header present but wrong format"""
        response = client.post(
            "/api/v1/runs",
            json={"name": "test"},
            headers={"Authorization": "NotBearer token"}
        )
        assert response.status_code == 401

    def test_empty_bearer_token_returns_401(self, client: TestClient):
        """Bearer keyword present but no token"""
        response = client.post(
            "/api/v1/runs",
            json={"name": "test"},
            headers={"Authorization": "Bearer "}
        )
        assert response.status_code == 401

    def test_valid_auth_passes(self, client: TestClient):
        """Valid auth header creates run successfully"""
        response = client.post(
            "/api/v1/runs",
            json={"name": "test"},
            headers=AUTH_HEADERS
        )
        assert response.status_code == 201


class TestRunNotFound:

    def test_get_nonexistent_run_returns_404(self, client: TestClient):
        """Valid UUID but run does not exist"""
        fake_id = "00000000-0000-0000-0000-000000000000"
        response = client.get(
            f"/api/v1/runs/{fake_id}",
            headers=AUTH_HEADERS
        )
        assert response.status_code == 404

    def test_get_run_invalid_uuid_returns_404(self, client: TestClient):
        """Non-UUID string as run ID returns 404 not 500"""
        response = client.get(
            "/api/v1/runs/not-a-valid-uuid",
            headers=AUTH_HEADERS
        )
        assert response.status_code == 404

    def test_patch_nonexistent_run_returns_404(self, client: TestClient):
        """Patching non-existent run returns 404"""
        fake_id = "00000000-0000-0000-0000-000000000000"
        response = client.patch(
            f"/api/v1/runs/{fake_id}",
            json={"status": "success"},
            headers=AUTH_HEADERS
        )
        assert response.status_code == 404

    def test_post_event_on_nonexistent_run_returns_404(self, client: TestClient):
        """Posting event to non-existent run returns 404"""
        fake_id = "00000000-0000-0000-0000-000000000000"
        response = client.post(
            f"/api/v1/runs/{fake_id}/events",
            json={
                "type": "LLM_CALL",
                "name": "test",
                "payload": {}
            },
            headers=AUTH_HEADERS
        )
        assert response.status_code == 404


class TestValidationErrors:

    def test_create_run_missing_name_returns_422(self, client: TestClient):
        """Run creation requires name field"""
        response = client.post(
            "/api/v1/runs",
            json={"metadata": {"env": "test"}},
            headers=AUTH_HEADERS
        )
        assert response.status_code == 422

    def test_create_run_empty_body_returns_422(self, client: TestClient):
        """Empty body returns 422"""
        response = client.post(
            "/api/v1/runs",
            json={},
            headers=AUTH_HEADERS
        )
        assert response.status_code == 422

    def test_patch_run_invalid_status_returns_422(self, client: TestClient):
        """Invalid status value returns 422"""
        create = client.post(
            "/api/v1/runs",
            json={"name": "test"},
            headers=AUTH_HEADERS
        )
        run_id = create.json()["id"]

        response = client.patch(
            f"/api/v1/runs/{run_id}",
            json={"status": "invalid_status"},
            headers=AUTH_HEADERS
        )
        assert response.status_code == 422

    def test_post_event_invalid_type_returns_422(self, client: TestClient):
        """Invalid event type returns 422"""
        create = client.post(
            "/api/v1/runs",
            json={"name": "test"},
            headers=AUTH_HEADERS
        )
        run_id = create.json()["id"]

        response = client.post(
            f"/api/v1/runs/{run_id}/events",
            json={
                "type": "INVALID_TYPE",
                "name": "test",
                "payload": {}
            },
            headers=AUTH_HEADERS
        )
        assert response.status_code == 422

    def test_post_event_missing_type_returns_422(self, client: TestClient):
        """Missing event type returns 422"""
        create = client.post(
            "/api/v1/runs",
            json={"name": "test"},
            headers=AUTH_HEADERS
        )
        run_id = create.json()["id"]

        response = client.post(
            f"/api/v1/runs/{run_id}/events",
            json={"name": "test"},
            headers=AUTH_HEADERS
        )
        assert response.status_code == 422


class TestAPIKeyIsolation:

    def test_different_api_key_cannot_see_runs(self, client: TestClient):
        """Runs are scoped to API key — different key returns empty"""
        # Create with test key
        client.post(
            "/api/v1/runs",
            json={"name": "private-agent"},
            headers=AUTH_HEADERS
        )

        # Query with different key
        response = client.get(
            "/api/v1/runs",
            headers={"Authorization": "Bearer kvq_completely_different_key"}
        )
        assert response.status_code == 200
        data = response.json()
        # Should see 0 runs — not the run created above
        assert data["total"] == 0

    def test_different_api_key_cannot_access_specific_run(
        self, client: TestClient
    ):
        """Cannot access another key's run by ID"""
        create = client.post(
            "/api/v1/runs",
            json={"name": "private-agent"},
            headers=AUTH_HEADERS
        )
        run_id = create.json()["id"]

        response = client.get(
            f"/api/v1/runs/{run_id}",
            headers={"Authorization": "Bearer kvq_completely_different_key"}
        )
        assert response.status_code == 404

    def test_different_api_key_cannot_patch_run(self, client: TestClient):
        """Cannot patch another key's run"""
        create = client.post(
            "/api/v1/runs",
            json={"name": "private-agent"},
            headers=AUTH_HEADERS
        )
        run_id = create.json()["id"]

        response = client.patch(
            f"/api/v1/runs/{run_id}",
            json={"status": "success"},
            headers={"Authorization": "Bearer kvq_completely_different_key"}
        )
        assert response.status_code == 404


class TestErrorResponseFormat:

    def test_404_response_has_detail_field(self, client: TestClient):
        """All error responses include a detail field"""
        fake_id = "00000000-0000-0000-0000-000000000000"
        response = client.get(
            f"/api/v1/runs/{fake_id}",
            headers=AUTH_HEADERS
        )
        assert response.status_code == 404
        data = response.json()
        assert "detail" in data

    def test_422_response_has_detail_field(self, client: TestClient):
        """Validation errors include detail field"""
        response = client.post(
            "/api/v1/runs",
            json={},
            headers=AUTH_HEADERS
        )
        assert response.status_code == 422
        data = response.json()
        assert "detail" in data

    def test_401_response_has_detail_field(self, client: TestClient):
        """Auth errors include detail field"""
        response = client.post(
            "/api/v1/runs",
            json={"name": "test"},
            headers={"Authorization": "NotBearer token"}
        )
        assert response.status_code == 401
        data = response.json()
        assert "detail" in data