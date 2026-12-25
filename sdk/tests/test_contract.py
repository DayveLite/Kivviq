"""
The shared telemetry contract (schemas/telemetry-v1.schema.json).

Other SDKs and the backend validate against the same file. These tests make
sure the contract itself cannot carry content, and that the Python SDK's own
field list matches it.
"""

import json

import pytest

from kivviq import event as event_module
from tests.conftest import SCHEMA_PATH

# Names that would mean "customer content". None may exist anywhere in the contract.
FORBIDDEN_FIELD_NAMES = {
    "prompt", "prompts", "messages", "message", "system_prompt", "system", "response", "responses",
    "completion", "content", "text", "arguments", "args", "input", "inputs", "output", "outputs",
    "result", "results", "payload", "metadata", "error_message", "exception_message", "traceback",
    "stack_trace", "context", "documents", "query", "body", "data", "labels", "tags", "attributes",
    "user_id", "user", "email",
}


@pytest.fixture(scope="module")
def schema():
    return json.loads(SCHEMA_PATH.read_text())


def _objects(node):
    if isinstance(node, dict):
        if node.get("type") == "object":
            yield node
        for value in node.values():
            yield from _objects(value)
    elif isinstance(node, list):
        for value in node:
            yield from _objects(value)


def test_contract_is_a_valid_schema(schema):
    import jsonschema
    jsonschema.Draft202012Validator.check_schema(schema)


def test_every_object_refuses_unknown_fields(schema):
    objects = list(_objects(schema))
    assert len(objects) >= 9
    for obj in objects:
        assert obj.get("additionalProperties") is False


def test_no_field_can_carry_content(schema):
    names = set()
    for obj in _objects(schema):
        names.update(obj.get("properties", {}))
    assert names, "no fields found"
    assert not (names & FORBIDDEN_FIELD_NAMES), sorted(names & FORBIDDEN_FIELD_NAMES)


def test_no_free_text_string_fields(schema):
    """Every string must be pinned by an enum, a const or a pattern."""
    for name, definition in schema["$defs"].items():
        for field, spec in definition["properties"].items():
            if spec.get("type") == "string":
                assert "enum" in spec or "pattern" in spec, "%s.%s is free text" % (name, field)


def test_numbers_are_bounded(schema):
    for name, definition in schema["$defs"].items():
        for field, spec in definition["properties"].items():
            if spec.get("type") == "integer":
                assert "minimum" in spec and "maximum" in spec, "%s.%s" % (name, field)


def test_events_are_the_approved_set(schema):
    assert set(schema["$defs"]) == {
        "AGENT_START", "AGENT_END", "LLM_REQUEST", "LLM_RESPONSE",
        "TOOL_START", "TOOL_END", "ERROR", "RETRY",
    }
    assert set(schema["$defs"]) == set(event_module.EventType.ALL)


def test_batch_size_is_capped(schema):
    assert schema["properties"]["events"]["maxItems"] == 100


@pytest.mark.parametrize("event_type", sorted(event_module.EventType.ALL))
def test_python_field_lists_match_the_contract(schema, event_type):
    """The SDK must allow exactly the fields the contract allows."""
    required, optional = event_module._SPECS[event_type]
    common = {"schema_version", "event_id", "run_id", "trace_id", "span_id", "parent_span_id",
              "type", "timestamp", "sdk_name", "sdk_version"}
    sdk_fields = common | set(required) | set(optional)
    assert sdk_fields == set(schema["$defs"][event_type]["properties"])
    contract_required = set(schema["$defs"][event_type]["required"])
    assert set(required) <= contract_required


@pytest.mark.parametrize("bad", [
    {"extra": "x"},
    {"prompt": "hello"},
    {"agent_name": "customer Jane Doe"},
    {"agent_name": "jane@example.com"},
    {"agent_name": "ab-" * 22},
])
def test_contract_rejects_content_and_private_looking_labels(schema, bad):
    import jsonschema
    base = {
        "schema_version": 1, "event_id": "a" * 32, "run_id": "b" * 32, "trace_id": "c" * 32,
        "span_id": "d" * 16, "type": "AGENT_START", "timestamp": "2026-12-08T10:00:00.000Z",
        "sdk_name": "python", "sdk_version": "0.3.0", "agent_name": "ok-agent",
    }
    base.update(bad)
    validator = jsonschema.Draft202012Validator(schema)
    assert list(validator.iter_errors({"schema_version": 1, "events": [base]}))
