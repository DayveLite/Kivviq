"""The privacy gate: labels, numbers and exception reduction."""

import json

import pytest

from kivviq import sanitize


class TestLabels:

    @pytest.mark.parametrize("value", [
        "support-agent", "web_search", "gpt-4o-mini-2024-07-18", "llama3.1:8b",
        "claude-sonnet-4-5-20250929", "models/gemini-2.0-flash",
        "us.anthropic.claude-3-5-sonnet-20241022-v2:0", "A", "ab-" * 21 + "a",
    ])
    def test_plain_labels_pass(self, value):
        assert sanitize.is_safe_label(value)

    @pytest.mark.parametrize("value", [
        "", " ", "customer Jane Doe", "jane@example.com", "x" * 65, "-leading-dash",
        "ab-" * 22,
        "summary of the quarterly report", None, 123, ["a"],
        "call_08012345678", "sk-proj-abcdefghijklmnop", "kvq_abcdefghijklmnopqrstuv",
        "eyJhbGciOiJIUzI1NiJ9abc", "a" * 32, "550e8400-e29b-41d4-a716-446655440000",
    ])
    def test_private_looking_or_malformed_labels_fail(self, value):
        assert not sanitize.is_safe_label(value)

    def test_clean_label_falls_back_and_never_logs_the_value(self, caplog):
        sanitize._warned.clear()
        with caplog.at_level("DEBUG", logger="kivviq"):
            assert sanitize.clean_label("customer Jane Doe jane@example.com", "tool name") == "unknown"
        assert "Jane" not in caplog.text and "example.com" not in caplog.text

    def test_environment(self):
        assert sanitize.clean_environment("production") == "production"
        assert sanitize.clean_environment("") is None
        assert sanitize.clean_environment("my secret env") is None
        assert sanitize.clean_environment("x" * 33) is None


class TestNumbers:

    def test_safe_int(self):
        assert sanitize.safe_int(5, 10) == 5
        assert sanitize.safe_int(5.0, 10) == 5
        assert sanitize.safe_int(True, 10) is None
        assert sanitize.safe_int(-1, 10) is None
        assert sanitize.safe_int(11, 10) is None
        assert sanitize.safe_int(2.5, 10) is None
        assert sanitize.safe_int("5", 10) is None
        assert sanitize.safe_int(float("nan"), 10) is None
        assert sanitize.safe_int(None, 10) is None


class TestVocabulary:

    def test_provider_names(self):
        assert sanitize.clean_provider("azure-openai") == "azure_openai"
        assert sanitize.clean_provider("OpenAI") == "openai"
        assert sanitize.clean_provider("some customer's provider") == "other"

    @pytest.mark.parametrize("raw,expected", [
        ("stop", "stop"), ("end_turn", "stop"), ("max_tokens", "length"),
        ("tool_calls", "tool_use"), ("STOP", "stop"), ("SAFETY", "content_filter"),
        ("guardrail_intervened", "content_filter"), ("who knows", "other"),
        (None, None), ("", None),
    ])
    def test_stop_reasons(self, raw, expected):
        assert sanitize.normalize_stop_reason(raw) == expected

    def test_enum_style_stop_reason(self):
        class FinishReason:
            name = "MAX_TOKENS"
        assert sanitize.normalize_stop_reason(FinishReason()) == "length"


class RateLimitError(Exception):
    status_code = 429


class FakeResponseError(Exception):
    def __init__(self, status):
        super().__init__("body text that must never be read")
        self.response = type("R", (), {"status_code": status})()


class TestCategorize:

    def test_status_429_is_rate_limit_and_retryable(self):
        info = sanitize.categorize_exception(RateLimitError("x"), "llm")
        assert info == {"category": "rate_limit", "exception_class": "RateLimitError", "retryable": True, "code": "429"}

    @pytest.mark.parametrize("status,category", [
        (401, "auth"), (403, "auth"), (408, "timeout"), (504, "timeout"),
        (400, "validation"), (422, "validation"), (500, "provider_error"), (503, "provider_error"),
    ])
    def test_status_mapping_via_response(self, status, category):
        info = sanitize.categorize_exception(FakeResponseError(status), "llm")
        assert info["category"] == category and info["code"] == str(status)

    def test_name_mapping(self):
        assert sanitize.categorize_exception(TimeoutError("x"))["category"] == "timeout"
        assert sanitize.categorize_exception(ConnectionError("x"))["category"] == "network"
        assert sanitize.categorize_exception(ValueError("x"))["category"] == "validation"

    def test_generic_bucket_depends_on_context(self):
        class Weird(Exception):
            pass
        assert sanitize.categorize_exception(Weird("x"), "llm")["category"] == "provider_error"
        assert sanitize.categorize_exception(Weird("x"), "tool")["category"] == "tool_error"
        assert sanitize.categorize_exception(Weird("x"), "internal")["category"] == "unknown"

    def test_value_error_in_a_tool_is_a_tool_error(self):
        assert sanitize.categorize_exception(ValueError("x"), "tool")["category"] == "tool_error"

    def test_the_message_is_never_in_the_result(self, canaries):
        exc = ValueError("%s %s" % (canaries["exception"], canaries["email"]))
        exc.args = (canaries["exception"], canaries["email"])
        exc.__cause__ = RuntimeError(canaries["prompt"])
        out = json.dumps(sanitize.categorize_exception(exc, "tool"))
        for value in canaries.values():
            assert value not in out

    def test_provider_code_only_from_the_fixed_vocabulary(self):
        class E(Exception):
            code = "rate_limit_exceeded"
        class Free(Exception):
            code = "please contact jane@example.com"
        assert sanitize.categorize_exception(E())["code"] == "rate_limit_exceeded"
        assert "code" not in sanitize.categorize_exception(Free())

    def test_provider_code_from_body_and_botocore_shape(self):
        class Body(Exception):
            body = {"error": {"code": "context_length_exceeded", "message": "the secret prompt"}}
        class Boto(Exception):
            response = {"Error": {"Code": "ThrottlingException", "Message": "secret"},
                        "ResponseMetadata": {"HTTPStatusCode": 400}}
        assert sanitize.categorize_exception(Body())["code"] == "context_length_exceeded"
        assert sanitize.categorize_exception(Boto())["code"] == "400"

    def test_odd_class_names_are_replaced(self):
        weird = type("Bad Name!", (Exception,), {})
        assert sanitize.categorize_exception(weird("x"))["exception_class"] == "Exception"
        leaky = type("jane_doe_08012345678", (Exception,), {})
        assert sanitize.categorize_exception(leaky("x"))["exception_class"] == "Exception"


def test_a_trailing_newline_is_never_accepted_as_a_label():
    # Python's `$` matches before a trailing newline; the contract (and every other SDK) does not.
    for bad in ("checkout\n", "checkout\r\n", "a\nb"):
        assert sanitize.clean_label(bad, "agent name") == "unknown", bad
        assert sanitize.clean_environment(bad) is None, bad
        assert not sanitize.is_safe_label(bad), bad
