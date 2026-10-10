"""
Tests for event types and payload builder.
"""

import pytest
from kivviq.event import EventType, build_event_payload


class TestEventType:

    def test_llm_call_constant(self):
        assert EventType.LLM_CALL == "LLM_CALL"

    def test_tool_call_constant(self):
        assert EventType.TOOL_CALL == "TOOL_CALL"

    def test_user_input_constant(self):
        assert EventType.USER_INPUT == "USER_INPUT"

    def test_output_constant(self):
        assert EventType.OUTPUT == "OUTPUT"

    def test_error_constant(self):
        assert EventType.ERROR == "ERROR"

    def test_all_set_contains_all_types(self):
        assert "LLM_CALL" in EventType.ALL
        assert "TOOL_CALL" in EventType.ALL
        assert "USER_INPUT" in EventType.ALL
        assert "OUTPUT" in EventType.ALL
        assert "ERROR" in EventType.ALL

    def test_all_set_has_five_types(self):
        assert len(EventType.ALL) == 5


class TestBuildEventPayload:

    def test_returns_dict(self):
        result = build_event_payload("LLM_CALL", "openai")
        assert isinstance(result, dict)

    def test_includes_type(self):
        result = build_event_payload("LLM_CALL", "openai")
        assert result["type"] == "LLM_CALL"

    def test_includes_name(self):
        result = build_event_payload("TOOL_CALL", "search_tool")
        assert result["name"] == "search_tool"

    def test_includes_payload(self):
        payload = {"model": "gpt-4", "tokens": 100}
        result = build_event_payload("LLM_CALL", "openai", payload)
        assert result["payload"] == payload

    def test_defaults_payload_to_empty_dict(self):
        result = build_event_payload("OUTPUT", "response")
        assert result["payload"] == {}

    def test_handles_none_payload(self):
        result = build_event_payload("OUTPUT", "response", None)
        assert result["payload"] == {}

    def test_complete_structure(self):
        result = build_event_payload(
            "LLM_CALL",
            "openai_gpt4",
            {"model": "gpt-4"}
        )
        assert set(result.keys()) == {"type", "name", "payload"}

    def test_works_with_all_event_types(self):
        for event_type in EventType.ALL:
            result = build_event_payload(event_type, "test")
            assert result["type"] == event_type