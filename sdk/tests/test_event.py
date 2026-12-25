"""Typed events: only approved fields, and every event matches the shared contract."""

import pytest

from kivviq.event import EventType, TelemetryError, build_event, new_id, new_span_id

IDS = dict(run_id="a" * 32, trace_id="b" * 32, span_id="c" * 16)

# One valid example of every event type.
EXAMPLES = {
    EventType.AGENT_START: dict(agent_name="support-agent", environment="production"),
    EventType.AGENT_END: dict(status="success", duration_ms=1200, error_category=None),
    EventType.LLM_REQUEST: dict(provider="openai", model="gpt-4o-mini", operation="chat", tools_available_count=2),
    EventType.LLM_RESPONSE: dict(status="success", duration_ms=800, tokens_in=10, tokens_out=20,
                                 tokens_total=30, stop_reason="stop", tool_calls_requested_count=0),
    EventType.TOOL_START: dict(tool_name="web_search"),
    EventType.TOOL_END: dict(tool_name="web_search", status="error", duration_ms=50,
                             error_category="timeout", error_code="504"),
    EventType.ERROR: dict(category="rate_limit", code="429", exception_class="RateLimitError", retryable=True),
    EventType.RETRY: dict(attempt=2, reason_category="rate_limit", delay_ms=500),
}


def test_every_event_type_has_an_example():
    assert set(EXAMPLES) == set(EventType.ALL)


@pytest.mark.parametrize("event_type", sorted(EXAMPLES))
def test_valid_events_match_the_contract(event_type, schema_validator):
    event = build_event(event_type, parent_span_id="d" * 16, **IDS, **EXAMPLES[event_type])
    schema_validator([event])
    assert event["type"] == event_type
    assert event["sdk_name"] == "python"
    assert event["timestamp"].endswith("Z")


def test_all_types_in_one_batch_validate(schema_validator):
    schema_validator([build_event(t, **IDS, **f) for t, f in EXAMPLES.items()])


def test_event_ids_are_unique():
    ids = {build_event(EventType.TOOL_START, tool_name="x", **IDS)["event_id"] for _ in range(50)}
    assert len(ids) == 50


def test_identifiers_have_the_right_shape():
    assert len(new_id()) == 32 and len(new_span_id()) == 16


class TestRefusals:

    @pytest.mark.parametrize("field", [
        "prompt", "messages", "system_prompt", "response", "content", "arguments", "input",
        "output", "message", "error_message", "metadata", "payload", "text", "result",
    ])
    def test_content_fields_do_not_exist(self, field, canaries):
        with pytest.raises(TelemetryError):
            build_event(EventType.LLM_RESPONSE, **IDS, status="success", duration_ms=1,
                        **{field: canaries["response"]})

    def test_the_old_content_event_types_are_gone(self):
        for old in ("USER_INPUT", "OUTPUT", "LLM_CALL", "TOOL_CALL", "LOG"):
            with pytest.raises(TelemetryError):
                build_event(old, **IDS, message="hi")

    def test_missing_required_field(self):
        with pytest.raises(TelemetryError):
            build_event(EventType.TOOL_START, **IDS)

    def test_a_required_label_must_be_plain(self, canaries):
        with pytest.raises(TelemetryError):
            build_event(EventType.TOOL_START, **IDS, tool_name=canaries["label"])
        with pytest.raises(TelemetryError):
            build_event(EventType.AGENT_START, **IDS, agent_name=canaries["email"])

    def test_bad_enum_is_refused(self):
        with pytest.raises(TelemetryError):
            build_event(EventType.TOOL_END, **IDS, tool_name="x", status="maybe", duration_ms=1)

    def test_bad_identifiers_are_refused(self):
        with pytest.raises(TelemetryError):
            build_event(EventType.TOOL_START, run_id="nope", trace_id="b" * 32, span_id="c" * 16, tool_name="x")
        with pytest.raises(TelemetryError):
            build_event(EventType.TOOL_START, **IDS, parent_span_id="short", tool_name="x")

    def test_an_invalid_optional_field_is_dropped_not_fatal(self, canaries):
        event = build_event(EventType.LLM_RESPONSE, **IDS, status="success", duration_ms=1,
                            tokens_in=-5, tokens_out="lots", error_code=canaries["email"], stop_reason="whatever")
        assert "tokens_in" not in event and "tokens_out" not in event and "error_code" not in event
        assert "stop_reason" not in event

    def test_none_optionals_are_omitted(self):
        event = build_event(EventType.AGENT_START, **IDS, agent_name="a", environment=None)
        assert "environment" not in event
