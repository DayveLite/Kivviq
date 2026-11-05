"""
Tests for Runs API endpoints

POST   /api/v1/runs
GET    /api/v1/runs
GET    /api/v1/runs/{run_id}
PATCH  /api/v1/runs/{run_id}
"""

import pytest
from fastapi.testclient import TestClient
from tests.conftest import AUTH_HEADERS


class TestCreateRun:

    def test_create_run_success(self, client: TestClient):
        response = client.post(
            "/api/v1/runs",
            json={
                "name": "test-agent",
                "metadata": {"environment": "test", "model": "gpt-4"}
            },
            headers=AUTH_HEADERS
        )

        assert response.status_code == 201
        data = response.json()
        assert data["name"] == "test-agent"
        assert data["status"] == "running"
        assert "id" in data
        assert "created_at" in data

    def test_create_run_without_metadata(self, client: TestClient):
        response = client.post(
            "/api/v1/runs",
            json={"name": "minimal-agent"},
            headers=AUTH_HEADERS
        )

        assert response.status_code == 201
        data = response.json()
        assert data["name"] == "minimal-agent"

    def test_create_run_no_auth(self, client: TestClient):
        response = client.post(
            "/api/v1/runs",
            json={"name": "test-agent"}
        )
        assert response.status_code == 422

    def test_create_run_invalid_auth(self, client: TestClient):
        response = client.post(
            "/api/v1/runs",
            json={"name": "test-agent"},
            headers={"Authorization": "InvalidFormat"}
        )
        assert response.status_code == 401

    def test_create_run_missing_name(self, client: TestClient):
        response = client.post(
            "/api/v1/runs",
            json={"metadata": {"env": "test"}},
            headers=AUTH_HEADERS
        )
        assert response.status_code == 422


class TestListRuns:

    def test_list_runs_empty(self, client: TestClient):
        response = client.get("/api/v1/runs", headers=AUTH_HEADERS)

        assert response.status_code == 200
        data = response.json()
        assert "runs" in data
        assert "total" in data
        assert isinstance(data["runs"], list)

    def test_list_runs_after_create(self, client: TestClient):
        # Create a run first
        client.post(
            "/api/v1/runs",
            json={"name": "list-test-agent"},
            headers=AUTH_HEADERS
        )

        response = client.get("/api/v1/runs", headers=AUTH_HEADERS)

        assert response.status_code == 200
        data = response.json()
        assert data["total"] >= 1
        assert len(data["runs"]) >= 1

    def test_list_runs_pagination(self, client: TestClient):
        response = client.get(
            "/api/v1/runs?skip=0&limit=10",
            headers=AUTH_HEADERS
        )
        assert response.status_code == 200


class TestGetRun:

    def test_get_run_success(self, client: TestClient):
        # Create a run
        create_response = client.post(
            "/api/v1/runs",
            json={"name": "get-test-agent"},
            headers=AUTH_HEADERS
        )
        run_id = create_response.json()["id"]

        # Get the run
        response = client.get(f"/api/v1/runs/{run_id}", headers=AUTH_HEADERS)

        assert response.status_code == 200
        data = response.json()
        assert data["id"] == run_id
        assert data["name"] == "get-test-agent"
        assert "events" in data
        assert "summary" in data

    def test_get_run_not_found(self, client: TestClient):
        fake_id = "00000000-0000-0000-0000-000000000000"
        response = client.get(f"/api/v1/runs/{fake_id}", headers=AUTH_HEADERS)
        assert response.status_code == 404

    def test_get_run_wrong_api_key(self, client: TestClient):
        # Create with one key
        create_response = client.post(
            "/api/v1/runs",
            json={"name": "secret-agent"},
            headers=AUTH_HEADERS
        )
        run_id = create_response.json()["id"]

        # Try to access with different key
        response = client.get(
            f"/api/v1/runs/{run_id}",
            headers={"Authorization": "Bearer kvq_different_key"}
        )
        assert response.status_code == 401


class TestUpdateRun:

    def test_end_run_success(self, client: TestClient):
        # Create a run
        create_response = client.post(
            "/api/v1/runs",
            json={"name": "patch-test-agent"},
            headers=AUTH_HEADERS
        )
        run_id = create_response.json()["id"]

        # End the run
        response = client.patch(
            f"/api/v1/runs/{run_id}",
            json={"status": "success"},
            headers=AUTH_HEADERS
        )

        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "success"
        assert data["ended_at"] is not None

    def test_end_run_with_error(self, client: TestClient):
        # Create a run
        create_response = client.post(
            "/api/v1/runs",
            json={"name": "error-agent"},
            headers=AUTH_HEADERS
        )
        run_id = create_response.json()["id"]

        # End with error
        response = client.patch(
            f"/api/v1/runs/{run_id}",
            json={
                "status": "error",
                "error_message": "Tool returned malformed JSON"
            },
            headers=AUTH_HEADERS
        )

        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "error"
        assert data["error_message"] == "Tool returned malformed JSON"

    def test_end_run_invalid_status(self, client: TestClient):
        create_response = client.post(
            "/api/v1/runs",
            json={"name": "status-test-agent"},
            headers=AUTH_HEADERS
        )
        run_id = create_response.json()["id"]

        response = client.patch(
            f"/api/v1/runs/{run_id}",
            json={"status": "invalid_status"},
            headers=AUTH_HEADERS
        )
        assert response.status_code == 422

    def test_end_run_not_found(self, client: TestClient):
        fake_id = "00000000-0000-0000-0000-000000000000"
        response = client.patch(
            f"/api/v1/runs/{fake_id}",
            json={"status": "success"},
            headers=AUTH_HEADERS
        )
        assert response.status_code == 404