"""
Tests for Kivviq main client class.
"""

import os
import pytest
from unittest.mock import patch, MagicMock
from kivviq import Kivviq
from kivviq.run import Run
from kivviq._state import get_default_client


# ──────────────────────────────────────────
# Sentinel + helpers
# ──────────────────────────────────────────

# Sentinel value — distinct from None and any dict
_UNSET = object()


def make_mock_http(post_return=_UNSET, patch_return=_UNSET):
    """
    Create a mock HTTP client.

    Default: returns standard success responses.
    Pass None explicitly to simulate backend being unreachable.
    """
    mock = MagicMock()

    mock.post.return_value = (
        {"id": "run-123", "status": "running"}
        if post_return is _UNSET
        else post_return
    )

    mock.patch.return_value = (
        {"id": "run-123", "status": "success"}
        if patch_return is _UNSET
        else patch_return
    )

    return mock


# ──────────────────────────────────────────
# Tests
# ──────────────────────────────────────────

class TestInit:

    def test_init_with_api_key(self):
        with patch("kivviq.client.KivviqHTTPClient"):
            client = Kivviq(api_key="kvq_test_123")
        assert client.api_key == "kvq_test_123"

    def test_init_default_backend_url(self):
        with patch("kivviq.client.KivviqHTTPClient"):
            client = Kivviq(api_key="kvq_test_123")
        assert client.backend_url == "https://kivviq.ethiodeploy.app"  # Default backend URL

    def test_init_custom_backend_url(self):
        with patch("kivviq.client.KivviqHTTPClient"):
            client = Kivviq(
                api_key="kvq_test_123",
                backend_url="https://api.kivviq.com"
            )
        assert client.backend_url == "https://api.kivviq.com"

    def test_init_empty_api_key_raises(self):
        # Empty string explicitly passed — should always raise
        # regardless of KIVVIQ_API_KEY env var
        with patch("kivviq.client.KivviqHTTPClient"):
            with pytest.raises(ValueError):
                Kivviq(api_key="")

    def test_init_no_api_key_raises(self):
        # Override KIVVIQ_API_KEY to empty so env var fallback also fails
        with patch.dict(os.environ, {"KIVVIQ_API_KEY": ""}, clear=False):
            with pytest.raises(ValueError):
                Kivviq()

    def test_init_sets_global_default(self):
        with patch("kivviq.client.KivviqHTTPClient"):
            client = Kivviq(api_key="kvq_test_123")
        assert get_default_client() is client

    def test_second_init_replaces_global(self):
        with patch("kivviq.client.KivviqHTTPClient"):
            client1 = Kivviq(api_key="kvq_first")
            client2 = Kivviq(api_key="kvq_second")

        assert get_default_client() is client2
        assert get_default_client() is not client1


class TestStartRun:

    def test_start_run_returns_run(self):
        with patch("kivviq.client.KivviqHTTPClient") as mock_class:
            mock_class.return_value = make_mock_http()
            client = Kivviq(api_key="kvq_test_123")

        run = client.start_run("my-agent")

        assert run is not None
        assert isinstance(run, Run)

    def test_start_run_uses_function_name(self):
        mock_http = make_mock_http()

        with patch("kivviq.client.KivviqHTTPClient") as mock_class:
            mock_class.return_value = mock_http
            client = Kivviq(api_key="kvq_test_123")

        client.start_run("my-specific-agent")

        call_args = mock_http.post.call_args
        assert call_args[0][1]["name"] == "my-specific-agent"

    def test_start_run_sends_metadata(self):
        mock_http = make_mock_http()

        with patch("kivviq.client.KivviqHTTPClient") as mock_class:
            mock_class.return_value = mock_http
            client = Kivviq(api_key="kvq_test_123")

        client.start_run(
            "agent",
            metadata={"environment": "test", "model": "gpt-4"}
        )

        call_args = mock_http.post.call_args
        assert call_args[0][1]["metadata"]["environment"] == "test"
        assert call_args[0][1]["metadata"]["model"] == "gpt-4"

    def test_start_run_backend_down_returns_none(self):
        mock_http = make_mock_http(post_return=None)  # Backend down

        with patch("kivviq.client.KivviqHTTPClient") as mock_class:
            mock_class.return_value = mock_http
            client = Kivviq(api_key="kvq_test_123")

        run = client.start_run("my-agent")

        assert run is None

    def test_start_run_stores_run_id(self):
        mock_http = make_mock_http(
            post_return={"id": "specific-run-id-999", "status": "running"}
        )

        with patch("kivviq.client.KivviqHTTPClient") as mock_class:
            mock_class.return_value = mock_http
            client = Kivviq(api_key="kvq_test_123")

        run = client.start_run("agent")
        assert run.run_id == "specific-run-id-999"


class TestTrace:

    def test_trace_returns_function_result(self):
        mock_http = make_mock_http()

        with patch("kivviq.client.KivviqHTTPClient") as mock_class:
            mock_class.return_value = mock_http
            client = Kivviq(api_key="kvq_test_123")

        @client.trace
        def my_function():
            return "hello world"

        result = my_function()
        assert result == "hello world"

    def test_trace_creates_run(self):
        mock_http = make_mock_http()

        with patch("kivviq.client.KivviqHTTPClient") as mock_class:
            mock_class.return_value = mock_http
            client = Kivviq(api_key="kvq_test_123")

        @client.trace
        def my_function():
            return "result"

        my_function()

        # First post call is to /api/v1/runs
        first_call = mock_http.post.call_args_list[0]
        assert first_call[0][0] == "/api/v1/runs"

    def test_trace_ends_run_with_success(self):
        mock_http = make_mock_http()

        with patch("kivviq.client.KivviqHTTPClient") as mock_class:
            mock_class.return_value = mock_http
            client = Kivviq(api_key="kvq_test_123")

        @client.trace
        def my_function():
            return "result"

        my_function()

        mock_http.patch.assert_called_once()
        call_args = mock_http.patch.call_args
        assert call_args[0][1]["status"] == "success"

    def test_trace_ends_run_with_error_on_exception(self):
        mock_http = make_mock_http()

        with patch("kivviq.client.KivviqHTTPClient") as mock_class:
            mock_class.return_value = mock_http
            client = Kivviq(api_key="kvq_test_123")

        @client.trace
        def failing_function():
            raise ValueError("Something broke")

        with pytest.raises(ValueError):
            failing_function()

        call_args = mock_http.patch.call_args
        assert call_args[0][1]["status"] == "error"
        assert "ValueError" in call_args[0][1]["error_message"]

    def test_trace_always_reraises_exception(self):
        """Critical: trace must NEVER swallow exceptions"""
        mock_http = make_mock_http()

        with patch("kivviq.client.KivviqHTTPClient") as mock_class:
            mock_class.return_value = mock_http
            client = Kivviq(api_key="kvq_test_123")

        @client.trace
        def critical_failure():
            raise RuntimeError("Critical system error")

        with pytest.raises(RuntimeError, match="Critical system error"):
            critical_failure()

    def test_trace_runs_function_when_backend_down(self):
        """Critical: function must execute even if backend is unreachable"""
        mock_http = make_mock_http(post_return=None)  # Backend down

        with patch("kivviq.client.KivviqHTTPClient") as mock_class:
            mock_class.return_value = mock_http
            client = Kivviq(api_key="kvq_test_123")

        executed = []

        @client.trace
        def my_function():
            executed.append(True)
            return "result"

        result = my_function()

        assert result == "result"
        assert len(executed) == 1

    def test_trace_preserves_function_name(self):
        mock_http = make_mock_http()

        with patch("kivviq.client.KivviqHTTPClient") as mock_class:
            mock_class.return_value = mock_http
            client = Kivviq(api_key="kvq_test_123")

        @client.trace
        def my_very_specific_function():
            return "result"

        assert my_very_specific_function.__name__ == "my_very_specific_function"

    def test_trace_uses_function_name_for_run(self):
        mock_http = make_mock_http()

        with patch("kivviq.client.KivviqHTTPClient") as mock_class:
            mock_class.return_value = mock_http
            client = Kivviq(api_key="kvq_test_123")

        @client.trace
        def flight_finder_agent():
            return "result"

        flight_finder_agent()

        first_call = mock_http.post.call_args_list[0]
        assert first_call[0][1]["name"] == "flight_finder_agent"