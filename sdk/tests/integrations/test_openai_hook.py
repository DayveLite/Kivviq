"""
Tests for OpenAI hook.

Split into two sections:
1. Tests that run regardless of whether openai is installed
   (use mocks for everything)
2. Tests that require openai to be installed
   (test actual patching behavior)
"""

import pytest
from unittest.mock import MagicMock, patch, PropertyMock

from kivviq.integrations.openai.hook import (
    OpenAIHook,
    _capture_llm_call,
    _truncate,
)


# ──────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────

def make_mock_run():
    """Create a mock Run with a tracked _log_event method"""
    run = MagicMock()
    run._log_event = MagicMock(return_value=True)
    return run


def make_mock_response(
    model="gpt-4",
    prompt_tokens=150,
    completion_tokens=302,
    content="Paris is the capital of France."
):
    """Create a mock OpenAI ChatCompletion response object"""
    response = MagicMock()
    response.model = model
    response.usage.prompt_tokens = prompt_tokens
    response.usage.completion_tokens = completion_tokens
    response.usage.total_tokens = prompt_tokens + completion_tokens
    response.choices[0].message.content = content
    return response


# ──────────────────────────────────────────────────────────────────
# Tests: _truncate (no openai required)
# ──────────────────────────────────────────────────────────────────

class TestTruncate:

    def test_short_text_unchanged(self):
        text = "Hello world"
        assert _truncate(text) == text

    def test_empty_string_unchanged(self):
        assert _truncate("") == ""

    def test_exact_max_length_unchanged(self):
        text = "x" * 2000
        assert _truncate(text, max_length=2000) == text

    def test_long_text_is_truncated(self):
        text = "x" * 5000
        result = _truncate(text, max_length=2000)
        assert len(result) < len(text)

    def test_truncated_text_has_notice(self):
        text = "x" * 5000
        result = _truncate(text, max_length=2000)
        assert "truncated" in result

    def test_truncated_text_starts_with_original(self):
        text = "Hello " + "x" * 5000
        result = _truncate(text, max_length=2000)
        assert result.startswith("Hello ")

    def test_custom_max_length(self):
        text = "x" * 100
        result = _truncate(text, max_length=50)
        assert len(result) < 100
        assert "truncated" in result


# ──────────────────────────────────────────────────────────────────
# Tests: _capture_llm_call (no openai required — uses mock response)
# ──────────────────────────────────────────────────────────────────

class TestCaptureLLMCall:

    def test_logs_llm_call_event(self):
        """A LLM_CALL event should be logged"""
        run = make_mock_run()
        response = make_mock_response()

        _capture_llm_call(
            run=run,
            kwargs={"model": "gpt-4", "messages": []},
            response=response,
            error=None,
            duration_ms=1200
        )

        run._log_event.assert_called_once()

    def test_event_type_is_llm_call(self):
        run = make_mock_run()
        response = make_mock_response()

        _capture_llm_call(
            run=run,
            kwargs={"model": "gpt-4", "messages": []},
            response=response,
            error=None,
            duration_ms=500
        )

        kwargs = run._log_event.call_args.kwargs
        assert kwargs["event_type"] == "LLM_CALL"

    def test_event_name_includes_model(self):
        run = make_mock_run()
        response = make_mock_response(model="gpt-4o-mini")

        _capture_llm_call(
            run=run,
            kwargs={"model": "gpt-4o-mini", "messages": []},
            response=response,
            error=None,
            duration_ms=500
        )

        kwargs = run._log_event.call_args.kwargs
        assert "gpt-4o-mini" in kwargs["name"]

    def test_payload_contains_model(self):
        run = make_mock_run()
        response = make_mock_response()

        _capture_llm_call(
            run=run,
            kwargs={"model": "gpt-4", "messages": []},
            response=response,
            error=None,
            duration_ms=500
        )

        payload = run._log_event.call_args.kwargs["payload"]
        assert payload["model"] == "gpt-4"

    def test_payload_contains_provider(self):
        run = make_mock_run()
        response = make_mock_response()

        _capture_llm_call(
            run=run,
            kwargs={"model": "gpt-4", "messages": []},
            response=response,
            error=None,
            duration_ms=500
        )

        payload = run._log_event.call_args.kwargs["payload"]
        assert payload["provider"] == "openai"

    def test_payload_contains_duration(self):
        run = make_mock_run()
        response = make_mock_response()

        _capture_llm_call(
            run=run,
            kwargs={"model": "gpt-4", "messages": []},
            response=response,
            error=None,
            duration_ms=2300
        )

        payload = run._log_event.call_args.kwargs["payload"]
        assert payload["duration_ms"] == 2300

    def test_payload_contains_tokens(self):
        run = make_mock_run()
        response = make_mock_response(
            prompt_tokens=150,
            completion_tokens=302
        )

        _capture_llm_call(
            run=run,
            kwargs={"model": "gpt-4", "messages": []},
            response=response,
            error=None,
            duration_ms=500
        )

        payload = run._log_event.call_args.kwargs["payload"]
        assert payload["tokens_in"] == 150
        assert payload["tokens_out"] == 302
        assert payload["tokens_total"] == 452

    def test_payload_contains_response_content(self):
        run = make_mock_run()
        response = make_mock_response(
            content="Paris is the capital of France."
        )

        _capture_llm_call(
            run=run,
            kwargs={"model": "gpt-4", "messages": []},
            response=response,
            error=None,
            duration_ms=500
        )

        payload = run._log_event.call_args.kwargs["payload"]
        assert payload["response"] == "Paris is the capital of France."

    def test_payload_contains_input_messages(self):
        run = make_mock_run()
        response = make_mock_response()

        messages = [
            {"role": "system", "content": "You are a helpful assistant."},
            {"role": "user", "content": "What is 2 + 2?"}
        ]

        _capture_llm_call(
            run=run,
            kwargs={"model": "gpt-4", "messages": messages},
            response=response,
            error=None,
            duration_ms=500
        )

        payload = run._log_event.call_args.kwargs["payload"]
        assert "messages" in payload
        assert len(payload["messages"]) == 2
        assert payload["messages"][0]["role"] == "system"
        assert payload["messages"][1]["role"] == "user"
        assert payload["messages"][1]["content"] == "What is 2 + 2?"

    def test_payload_contains_error(self):
        run = make_mock_run()
        error = Exception("Rate limit exceeded")

        _capture_llm_call(
            run=run,
            kwargs={"model": "gpt-4", "messages": []},
            response=None,
            error=error,
            duration_ms=100
        )

        payload = run._log_event.call_args.kwargs["payload"]
        assert "error" in payload
        assert "Rate limit exceeded" in payload["error"]

    def test_none_response_does_not_crash(self):
        """None response should be handled gracefully"""
        run = make_mock_run()

        _capture_llm_call(
            run=run,
            kwargs={"model": "gpt-4", "messages": []},
            response=None,
            error=None,
            duration_ms=0
        )

        # Should still log an event (without tokens/response)
        run._log_event.assert_called_once()

    def test_missing_model_uses_unknown(self):
        """Missing model key should default to 'unknown'"""
        run = make_mock_run()
        response = make_mock_response()

        _capture_llm_call(
            run=run,
            kwargs={},  # No model key
            response=response,
            error=None,
            duration_ms=500
        )

        payload = run._log_event.call_args.kwargs["payload"]
        assert payload["model"] == "unknown"

    def test_logging_failure_does_not_raise(self):
        """If _log_event fails, _capture_llm_call should not raise"""
        run = make_mock_run()
        run._log_event.side_effect = Exception("Unexpected failure")

        # Should not raise
        _capture_llm_call(
            run=run,
            kwargs={"model": "gpt-4", "messages": []},
            response=None,
            error=None,
            duration_ms=0
        )


# ──────────────────────────────────────────────────────────────────
# Tests: OpenAIHook class (requires openai to be installed)
# ──────────────────────────────────────────────────────────────────

class TestOpenAIHookWithOpenAI:
    """
    These tests require openai to be installed.
    They verify actual class-level patching behavior.
    Skipped automatically if openai is not installed.
    """

    @pytest.fixture(autouse=True)
    def require_openai(self):
        pytest.importorskip(
            "openai",
            reason="openai package not installed — skipping hook patch tests"
        )

    @pytest.fixture(autouse=True)
    def restore_completions(self):
        """
        Ensure Completions.create is restored after each test.
        Prevents test pollution if uninstall() is not called.
        """
        from openai.resources.chat.completions import Completions
        original = Completions.create
        yield
        Completions.create = original

    def test_install_returns_true(self):
        run = make_mock_run()
        hook = OpenAIHook(run)
        result = hook.install()
        assert result is True

    def test_install_sets_installed_flag(self):
        run = make_mock_run()
        hook = OpenAIHook(run)
        hook.install()
        assert hook._installed is True

    def test_install_patches_completions_create(self):
        from openai.resources.chat.completions import Completions
        original_create = Completions.create

        run = make_mock_run()
        hook = OpenAIHook(run)
        hook.install()

        assert Completions.create is not original_create
        hook.uninstall()

    def test_uninstall_restores_original(self):
        from openai.resources.chat.completions import Completions
        original_create = Completions.create

        run = make_mock_run()
        hook = OpenAIHook(run)
        hook.install()
        hook.uninstall()

        assert Completions.create is original_create

    def test_uninstall_clears_installed_flag(self):
        run = make_mock_run()
        hook = OpenAIHook(run)
        hook.install()
        hook.uninstall()
        assert hook._installed is False

    def test_uninstall_on_fresh_hook_does_not_raise(self):
        """Calling uninstall before install should not raise"""
        run = make_mock_run()
        hook = OpenAIHook(run)
        hook.uninstall()  # Should not raise

    def test_hook_captures_call_on_create(self):
        """Calling create() after installing hook should log an event"""
        from openai.resources.chat.completions import Completions

        run = make_mock_run()
        hook = OpenAIHook(run)
        hook.install()

        # Mock the original method (so we don't make real API calls)
        mock_original = MagicMock(return_value=make_mock_response())
        hook._original_create = mock_original

        # Create a mock Completions instance
        mock_instance = MagicMock()

        # Call the patched create
        Completions.create(
            mock_instance,
            model="gpt-4",
            messages=[{"role": "user", "content": "Hello"}]
        )

        # Verify event was logged
        run._log_event.assert_called_once()
        kwargs = run._log_event.call_args.kwargs
        assert kwargs["event_type"] == "LLM_CALL"

        hook.uninstall()


# ──────────────────────────────────────────────────────────────────
# Tests: OpenAIHook graceful failure (openai not installed)
# ──────────────────────────────────────────────────────────────────

class TestOpenAIHookWithoutOpenAI:

    def test_install_returns_false_when_openai_missing(self):
        """If openai is not importable, install() returns False"""
        run = make_mock_run()
        hook = OpenAIHook(run)

        with patch.dict("sys.modules", {
            "openai": None,
            "openai.resources": None,
            "openai.resources.chat": None,
            "openai.resources.chat.completions": None
        }):
            result = hook.install()

        assert result is False
        assert hook._installed is False

    def test_install_does_not_raise_when_openai_missing(self):
        """Missing openai must never raise"""
        run = make_mock_run()
        hook = OpenAIHook(run)

        with patch.dict("sys.modules", {
            "openai": None,
            "openai.resources": None,
            "openai.resources.chat": None,
            "openai.resources.chat.completions": None
        }):
            # Must not raise
            hook.install()