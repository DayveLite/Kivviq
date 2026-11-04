"""
Event types and payload helpers.

Event types are the vocabulary of "what happened":
- LLM_CALL  → a language model was called
- TOOL_CALL → an external tool was invoked
- USER_INPUT → something came from the user
- OUTPUT    → agent produced a final response
- ERROR     → something went wrong
"""

from typing import Optional, Dict, Any


class EventType:
    """All valid event types"""
    LLM_CALL   = "LLM_CALL"
    TOOL_CALL  = "TOOL_CALL"
    USER_INPUT = "USER_INPUT"
    OUTPUT     = "OUTPUT"
    ERROR      = "ERROR"

    ALL = {LLM_CALL, TOOL_CALL, USER_INPUT, OUTPUT, ERROR}


def build_event_payload(
    event_type: str,
    name: str,
    payload: Optional[Dict[str, Any]] = None
) -> Dict[str, Any]:
    """
    Build a valid event payload dict for the API.

    Args:
        event_type: One of EventType values
        name: Descriptive name (e.g. "openai_gpt4", "search_tool")
        payload: Any additional data (model, tokens, latency, etc.)

    Returns:
        Dict ready to POST to /api/v1/runs/{id}/events
    """
    return {
        "type": event_type,
        "name": name,
        "payload": payload or {}
    }