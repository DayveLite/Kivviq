"""
Tests for KivviqHTTPClient.

Key rule being tested:
- NEVER raises exceptions
- Returns None on any failure
"""

import pytest
import requests
from unittest.mock import patch, MagicMock
from kivviq.http_client import KivviqHTTPClient


@pytest.fixture
def client():
    return KivviqHTTPClient(
        api_key="kvq_test_123",
        backend_url="http://localhost:8000"
    )


class TestInit:

    def test_stores_api_key(self, client):
        assert client.api_key == "kvq_test_123"

    def test_stores_backend_url(self, client):
        assert client.backend_url == "http://localhost:8000"

    def test_strips_trailing_slash(self):
        c = KivviqHTTPClient(api_key="key", backend_url="http://localhost:8000/")
        assert c.backend_url == "http://localhost:8000"

    def test_session_has_auth_header(self, client):
        assert "Authorization" in client.session.headers
        assert client.session.headers["Authorization"] == "Bearer kvq_test_123"


class TestPost:

    def test_post_success_returns_dict(self, client):
        mock_response = MagicMock()
        mock_response.json.return_value = {"id": "run-123", "status": "running"}
        mock_response.raise_for_status.return_value = None

        with patch.object(client.session, "post", return_value=mock_response):
            result = client.post("/api/v1/runs", {"name": "test"})

        assert result == {"id": "run-123", "status": "running"}

    def test_post_connection_error_returns_none(self, client):
        with patch.object(
            client.session, "post",
            side_effect=requests.exceptions.ConnectionError
        ):
            result = client.post("/api/v1/runs", {"name": "test"})

        assert result is None

    def test_post_timeout_returns_none(self, client):
        with patch.object(
            client.session, "post",
            side_effect=requests.exceptions.Timeout
        ):
            result = client.post("/api/v1/runs", {"name": "test"})

        assert result is None

    def test_post_http_error_returns_none(self, client):
        mock_response = MagicMock()
        mock_response.raise_for_status.side_effect = (
            requests.exceptions.HTTPError("404")
        )

        with patch.object(client.session, "post", return_value=mock_response):
            result = client.post("/api/v1/runs", {"name": "test"})

        assert result is None

    def test_post_never_raises(self, client):
        """Critical: POST must never raise regardless of error"""
        with patch.object(
            client.session, "post",
            side_effect=Exception("Unexpected error")
        ):
            result = client.post("/api/v1/runs", {"name": "test"})

        assert result is None


class TestPatch:

    def test_patch_success_returns_dict(self, client):
        mock_response = MagicMock()
        mock_response.json.return_value = {"id": "run-123", "status": "success"}
        mock_response.raise_for_status.return_value = None

        with patch.object(client.session, "patch", return_value=mock_response):
            result = client.patch(
                "/api/v1/runs/run-123",
                {"status": "success"}
            )

        assert result == {"id": "run-123", "status": "success"}

    def test_patch_connection_error_returns_none(self, client):
        with patch.object(
            client.session, "patch",
            side_effect=requests.exceptions.ConnectionError
        ):
            result = client.patch("/api/v1/runs/run-123", {"status": "success"})

        assert result is None

    def test_patch_never_raises(self, client):
        with patch.object(
            client.session, "patch",
            side_effect=Exception("Unexpected")
        ):
            result = client.patch("/api/v1/runs/run-123", {"status": "success"})

        assert result is None


class TestGet:

    def test_get_success_returns_dict(self, client):
        mock_response = MagicMock()
        mock_response.json.return_value = {"runs": [], "total": 0}
        mock_response.raise_for_status.return_value = None

        with patch.object(client.session, "get", return_value=mock_response):
            result = client.get("/api/v1/runs")

        assert result == {"runs": [], "total": 0}

    def test_get_never_raises(self, client):
        with patch.object(
            client.session, "get",
            side_effect=Exception("Unexpected")
        ):
            result = client.get("/api/v1/runs")

        assert result is None


class TestProductionSafeguards:

    def test_post_is_not_retried(self, client):
        """POST must execute only once, even after a timeout."""
        with patch.object(
            client.session,
            "post",
            side_effect=requests.exceptions.Timeout
        ) as mock_post:
            result = client.post(
                "/api/v1/runs",
                {"name": "test"}
            )

        assert result is None
        assert mock_post.call_count == 1

    def test_get_retries_transient_failure(self, client):
        """GET should retry a transient connection failure."""
        mock_response = MagicMock()
        mock_response.json.return_value = {"runs": [], "total": 0}
        mock_response.raise_for_status.return_value = None

        with patch.object(
            client.session,
            "get",
            side_effect=[
                requests.exceptions.ConnectionError,
                mock_response
            ]
        ) as mock_get:
            with patch("kivviq.http_client.time.sleep"):
                result = client.get("/api/v1/runs")

        assert result == {"runs": [], "total": 0}
        assert mock_get.call_count == 2

    def test_repr_redacts_api_key(self, client):
        """API keys must never appear in object representations."""
        representation = repr(client)

        assert "kvq_test_123" not in representation
        assert "[REDACTED]" in representation


class TestIdempotentPost:

    def test_idempotent_post_is_retried_on_transient_failure(self, client):
        ok = MagicMock()
        ok.json.return_value = {"accepted": 1}
        ok.raise_for_status.return_value = None
        with patch.object(client.session, "post",
                          side_effect=[requests.exceptions.ConnectionError(), ok]) as post, \
                patch("kivviq.http_client.time.sleep"):
            assert client.post("/x", {}, idempotent=True) == {"accepted": 1}
        assert post.call_count == 2

    def test_idempotent_post_still_gives_up_and_returns_none(self, client):
        with patch.object(client.session, "post",
                          side_effect=requests.exceptions.ConnectionError()) as post, \
                patch("kivviq.http_client.time.sleep"):
            assert client.post("/x", {}, idempotent=True) is None
        assert post.call_count == 2

    def test_plain_post_is_still_one_attempt(self, client):
        with patch.object(client.session, "post",
                          side_effect=requests.exceptions.ConnectionError()) as post:
            assert client.post("/x", {}) is None
        assert post.call_count == 1
