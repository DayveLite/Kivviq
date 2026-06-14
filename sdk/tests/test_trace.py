"""
Tests for standalone @trace decorator.
"""

import pytest
from unittest.mock import patch, MagicMock
from kivviq import trace, Kivviq
from kivviq._state import get_default_client, clear_default_client


def make_mock_client():
    """Helper: create Kivviq with mocked HTTP"""
    mock_http = MagicMock()
    mock_http.post.return_value = {"id": "run-999", "status": "running"}
    mock_http.patch.return_value = {"id": "run-999", "status": "success"}

    with patch("kivviq.client.KivviqHTTPClient") as mock_class:
        mock_class.return_value = mock_http
        client = Kivviq(api_key="kvq_global_test")

    return client, mock_http


class TestStandaloneTrace:

    def test_trace_runs_function_without_client(self):
        """Without any client, function still runs normally"""
        clear_default_client()

        @trace
        def my_function():
            return "hello"

        result = my_function()
        assert result == "hello"

    def test_trace_uses_global_client(self):
        """@trace picks up global client when available"""
        client, mock_http = make_mock_client()

        assert get_default_client() is client

        @trace
        def my_function():
            return "traced"

        result = my_function()

        assert result == "traced"
        mock_http.post.assert_called_once()

    def test_trace_creates_run_with_function_name(self):
        client, mock_http = make_mock_client()

        @trace
        def search_agent():
            return "result"

        search_agent()

        call_args = mock_http.post.call_args
        assert call_args[0][1]["name"] == "search_agent"

    def test_trace_ends_run_on_success(self):
        client, mock_http = make_mock_client()

        @trace
        def my_function():
            return "ok"

        my_function()

        call_args = mock_http.patch.call_args
        assert call_args[0][1]["status"] == "success"

    def test_trace_ends_run_on_exception(self):
        client, mock_http = make_mock_client()

        @trace
        def failing():
            raise KeyError("missing key")

        with pytest.raises(KeyError):
            failing()

        call_args = mock_http.patch.call_args
        assert call_args[0][1]["status"] == "error"
        assert "KeyError" in call_args[0][1]["error_message"]

    def test_trace_always_reraises(self):
        """Critical: standalone @trace must never swallow exceptions"""
        client, mock_http = make_mock_client()

        @trace
        def dangerous():
            raise SystemError("Fatal")

        with pytest.raises(SystemError, match="Fatal"):
            dangerous()

    def test_trace_preserves_function_name(self):
        @trace
        def my_named_function():
            return "result"

        assert my_named_function.__name__ == "my_named_function"

    def test_trace_passes_args_correctly(self):
        client, mock_http = make_mock_client()

        @trace
        def add(a, b):
            return a + b

        result = add(3, 4)
        assert result == 7

    def test_trace_passes_kwargs_correctly(self):
        client, mock_http = make_mock_client()

        @trace
        def greet(name, greeting="Hello"):
            return f"{greeting}, {name}"

        result = greet("Alice", greeting="Hi")
        assert result == "Hi, Alice"