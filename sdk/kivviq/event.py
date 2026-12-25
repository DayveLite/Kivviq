"""
Typed telemetry events.

This is the only way an event is built. Each event type has a fixed list of
fields; any other field is refused. There is no field that can carry a prompt,
a response, a tool argument or a tool result, and no function here takes a
free-form dictionary.

The rules mirror schemas/telemetry-v1.schema.json. A test checks every event
this module can produce against that schema.
"""

import re
import uuid
from datetime import datetime, timezone
from typing import Any, Callable, Dict, Optional

from kivviq import sanitize
from kivviq.config import SDK_LANGUAGE, SDK_VERSION

SCHEMA_VERSION = 1


class TelemetryError(ValueError):
    """An event could not be built. The event is dropped; developer code is never affected."""


class EventType:
    AGENT_START = "AGENT_START"
    AGENT_END = "AGENT_END"
    LLM_REQUEST = "LLM_REQUEST"
    LLM_RESPONSE = "LLM_RESPONSE"
    TOOL_START = "TOOL_START"
    TOOL_END = "TOOL_END"
    ERROR = "ERROR"
    RETRY = "RETRY"

    ALL = frozenset({
        AGENT_START, AGENT_END, LLM_REQUEST, LLM_RESPONSE,
        TOOL_START, TOOL_END, ERROR, RETRY,
    })


# ── Field validators: each returns the clean value or raises TelemetryError ──

def _label(value: Any) -> str:
    if not sanitize.is_safe_label(value):
        raise TelemetryError("not a plain label")
    return value


def _env(value: Any) -> str:
    if not sanitize.is_safe_label(value, sanitize.ENV_RE):
        raise TelemetryError("not a plain environment label")
    return value


def _code(value: Any) -> str:
    if not (isinstance(value, str) and sanitize.CODE_RE.match(value) and not sanitize.looks_private(value)):
        raise TelemetryError("not a safe code")
    return value


def _class(value: Any) -> str:
    if not (isinstance(value, str) and sanitize.CLASS_RE.match(value) and not sanitize.looks_private(value)):
        raise TelemetryError("not a class name")
    return value


def _enum(allowed) -> Callable[[Any], str]:
    def check(value: Any) -> str:
        if value not in allowed:
            raise TelemetryError("value not in the allowed list")
        return value
    return check


def _int(lo: int, hi: int) -> Callable[[Any], int]:
    def check(value: Any) -> int:
        n = sanitize.safe_int(value, hi, lo)
        if n is None:
            raise TelemetryError("not an integer in range")
        return n
    return check


def _bool(value: Any) -> bool:
    if not isinstance(value, bool):
        raise TelemetryError("not a boolean")
    return value


_STATUS = _enum({"success", "error"})
_AGENT_STATUS = _enum({"success", "error", "cancelled"})
_CATEGORY = _enum(sanitize.CATEGORIES)
_PROVIDER = _enum(sanitize.PROVIDERS)
_STOP = _enum(sanitize.STOP_REASONS)
_DURATION = _int(0, 86_400_000)

# type -> (required fields, optional fields)
_SPECS: Dict[str, Any] = {
    EventType.AGENT_START: (
        {"agent_name": _label},
        {"environment": _env},
    ),
    EventType.AGENT_END: (
        {"status": _AGENT_STATUS, "duration_ms": _DURATION},
        {"error_category": _CATEGORY},
    ),
    EventType.LLM_REQUEST: (
        {"provider": _PROVIDER, "model": _label, "operation": _enum({"chat", "completion", "embedding"})},
        {"tools_available_count": _int(0, 10_000)},
    ),
    EventType.LLM_RESPONSE: (
        {"status": _STATUS, "duration_ms": _DURATION},
        {
            "tokens_in": _int(0, 10 ** 9),
            "tokens_out": _int(0, 10 ** 9),
            "tokens_total": _int(0, 2 * 10 ** 9),
            "stop_reason": _STOP,
            "tool_calls_requested_count": _int(0, 10_000),
            "error_category": _CATEGORY,
            "error_code": _code,
        },
    ),
    EventType.TOOL_START: (
        {"tool_name": _label},
        {},
    ),
    EventType.TOOL_END: (
        {"tool_name": _label, "status": _STATUS, "duration_ms": _DURATION},
        {"error_category": _CATEGORY, "error_code": _code},
    ),
    EventType.ERROR: (
        {"category": _CATEGORY},
        {"code": _code, "exception_class": _class, "retryable": _bool},
    ),
    EventType.RETRY: (
        {"attempt": _int(1, 1000), "reason_category": _CATEGORY},
        {"delay_ms": _int(0, 3_600_000)},
    ),
}


def new_id() -> str:
    return uuid.uuid4().hex


def new_span_id() -> str:
    return uuid.uuid4().hex[:16]


def utc_now_iso(epoch: Optional[float] = None) -> str:
    moment = datetime.fromtimestamp(epoch, tz=timezone.utc) if epoch is not None else datetime.now(timezone.utc)
    return moment.strftime("%Y-%m-%dT%H:%M:%S.") + "%03dZ" % (moment.microsecond // 1000)


_ID32 = re.compile(r"^[0-9a-f]{32}\Z")
_ID16 = re.compile(r"^[0-9a-f]{16}\Z")


def build_event(
    event_type: str,
    *,
    run_id: str,
    trace_id: str,
    span_id: str,
    parent_span_id: Optional[str] = None,
    timestamp: Optional[str] = None,
    **fields: Any,
) -> Dict[str, Any]:
    """
    Build one event, or raise TelemetryError.

    Unknown fields and invalid required fields raise. An invalid optional field
    is dropped, so one odd value does not cost the whole event.
    """
    spec = _SPECS.get(event_type)
    if spec is None:
        raise TelemetryError("unknown event type")
    required, optional = spec

    for name, ident, pattern in (
        ("run_id", run_id, _ID32), ("trace_id", trace_id, _ID32), ("span_id", span_id, _ID16),
    ):
        if not (isinstance(ident, str) and pattern.match(ident)):
            raise TelemetryError("bad identifier: " + name)
    if parent_span_id is not None and not (isinstance(parent_span_id, str) and _ID16.match(parent_span_id)):
        raise TelemetryError("bad identifier: parent_span_id")

    event: Dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "event_id": new_id(),
        "run_id": run_id,
        "trace_id": trace_id,
        "span_id": span_id,
        "type": event_type,
        "timestamp": timestamp or utc_now_iso(),
        "sdk_name": SDK_LANGUAGE,
        "sdk_version": SDK_VERSION,
    }
    if parent_span_id:
        event["parent_span_id"] = parent_span_id

    unknown = set(fields) - set(required) - set(optional)
    if unknown:
        # Field names are code, not data, so naming them is safe.
        raise TelemetryError("field not allowed for %s: %s" % (event_type, ", ".join(sorted(unknown))))

    for name, check in required.items():
        if name not in fields or fields[name] is None:
            raise TelemetryError("missing required field: " + name)
        event[name] = check(fields[name])

    for name, check in optional.items():
        value = fields.get(name)
        if value is None:
            continue
        try:
            event[name] = check(value)
        except TelemetryError:
            continue

    return event
