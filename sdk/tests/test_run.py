"""
Tests for the Run class.
"""

import pytest
from unittest.mock import MagicMock, patch
from kivviq.run import Run
from kivviq.event import EventType


def make_mock_http(post_return=None, patch_return=None):
    """Create a mock HTTP client."""
    mock = MagicMock()
    mock.post.return_value = (
        post_return if post_return is not None
        else {"event_id": "evt-123", "timestamp": "2026-06-14T10:00:00"}
    )
    mock.patch.return_value = (
        patch_return if patch_return is not None
        else {"id": "run-123", "status": "success"}
    )
    return mock


class TestRunInit:

    def test_stores_run_id(self):
        mock_http = make_mock_http()
        run = Run(run_id="run-123", http_client=mock_http)
        assert run.run_id == "run-123"

    def test_not_ended_initially(self):
        mock_http = make_mock_http()
        run = Run(run_id="run-123", http_client=mock_http)
        assert run._ended is False

    def test_repr_shows_run_id(self):
        mock_http = make_mock_http()
        run = Run(run_id="run-abc", http_client=mock_http)
        assert "run-abc" in repr(run)

    def test_repr_shows_ended_status(self):
        mock_http = make_mock_http()
        run = Run(run_id="run-abc", http_client=mock_http)
        assert "False" in repr(run)


class TestRunLog:

    def test_log_sends_user_input_event(self):
        mock_http = make_mock_http()
        run = Run(run_id="run-123", http_client=mock_http)

        run.log("Starting agent")

        mock_http.post.assert_called_once()
        call_args = mock_http.post.call_args
        data = call_args[0][1]
        assert data["type"] == EventType.USER_INPUT

    def test_log_includes_message_in_payload(self):
        mock_http = make_mock_http()
        run = Run(run_id="run-123", http_client=mock_http)

        run.log("My message")

        call_args = mock_http.post.call_args
        data = call_args[0][1]
        assert data["payload"]["message"] == "My message"

    def test_log_includes_metadata(self):
        mock_http = make_mock_http()
        run = Run(run_id="run-123", http_client=mock_http)

        run.log("Step 1", metadata={"step": 1})

        call_args = mock_http.post.call_args
        data = call_args[0][1]
        assert data["payload"]["step"] == 1

    def test_log_returns_true_on_success(self):
        mock_http = make_mock_http()
        run = Run(run_id="run-123", http_client=mock_http)

        result = run.log("test")
        assert result is True

    def test_log_returns_false_when_backend_down(self):
        mock_http = MagicMock()
        mock_http.post.return_value = None
        run = Run(run_id="run-123", http_client=mock_http)

        result = run.log("test")
        assert result is False

    def test_log_does_nothing_after_run_ended(self):
        mock_http = make_mock_http()
        run = Run(run_id="run-123", http_client=mock_http)
        run._ended = True

        result = run.log("too late")
        assert result is False
        # Should not have called post
        mock_http.post.assert_not_called()


class TestRunEnd:

    def test_end_sends_patch_request(self):
        mock_http = make_mock_http()
        run = Run(run_id="run-123", http_client=mock_http)

        run.end(status="success")

        mock_http.patch.assert_called_once()

    def test_end_sends_correct_path(self):
        mock_http = make_mock_http()
        run = Run(run_id="run-123", http_client=mock_http)

        run.end(status="success")

        call_args = mock_http.patch.call_args
        assert call_args[0][0] == "/api/v1/runs/run-123"

    def test_end_sends_success_status(self):
        mock_http = make_mock_http()
        run = Run(run_id="run-123", http_client=mock_http)

        run.end(status="success")

        call_args = mock_http.patch.call_args
        assert call_args[0][1]["status"] == "success"

    def test_end_sends_error_status(self):
        mock_http = make_mock_http()
        run = Run(run_id="run-123", http_client=mock_http)

        run.end(status="error", error_message="Something broke")

        call_args = mock_http.patch.call_args
        assert call_args[0][1]["status"] == "error"
        assert call_args[0][1]["error_message"] == "Something broke"

    def test_end_marks_run_as_ended(self):
        mock_http = make_mock_http()
        run = Run(run_id="run-123", http_client=mock_http)

        run.end(status="success")

        assert run._ended is True

    def test_end_returns_true_on_success(self):
        mock_http = make_mock_http()
        run = Run(run_id="run-123", http_client=mock_http)

        result = run.end(status="success")
        assert result is True

    def test_end_returns_false_when_backend_down(self):
        mock_http = MagicMock()
        mock_http.patch.return_value = None
        run = Run(run_id="run-123", http_client=mock_http)

        result = run.end(status="success")
        assert result is False

    def test_end_does_nothing_if_already_ended(self):
        mock_http = make_mock_http()
        run = Run(run_id="run-123", http_client=mock_http)
        run.end(status="success")

        # Second call should not make another request
        mock_http.patch.reset_mock()
        result = run.end(status="success")

        assert result is False
        mock_http.patch.assert_not_called()


class TestRunLogEvent:

    def test_log_event_sends_correct_type(self):
        mock_http = make_mock_http()
        run = Run(run_id="run-123", http_client=mock_http)

        run._log_event(
            event_type="LLM_CALL",
            name="openai_gpt4",
            payload={"model": "gpt-4"}
        )

        call_args = mock_http.post.call_args
        data = call_args[0][1]
        assert data["type"] == "LLM_CALL"
        assert data["name"] == "openai_gpt4"

    def test_log_event_sends_payload(self):
        mock_http = make_mock_http()
        run = Run(run_id="run-123", http_client=mock_http)

        payload = {"model": "gpt-4", "tokens_in": 100}
        run._log_event(
            event_type="LLM_CALL",
            name="test",
            payload=payload
        )

        call_args = mock_http.post.call_args
        assert call_args[0][1]["payload"] == payload

    def test_log_event_blocked_after_ended(self):
        mock_http = make_mock_http()
        run = Run(run_id="run-123", http_client=mock_http)
        run._ended = True

        result = run._log_event("LLM_CALL", "test")
        assert result is False
        mock_http.post.assert_not_called()