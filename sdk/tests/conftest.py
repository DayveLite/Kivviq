"""
SDK test configuration and shared fixtures.
"""

import copy
import json
from pathlib import Path

import pytest

SCHEMA_PATH = Path(__file__).resolve().parents[2] / "schemas" / "telemetry-v1.schema.json"

# Unique strings that stand in for private customer content. If one of these
# ever shows up in anything Kivviq sends or logs, a test fails.
CANARIES = {
    "prompt": "CANARY-PROMPT-7f3a91",
    "system": "CANARY-SYSTEM-2b8c44",
    "response": "CANARY-RESPONSE-91d0e5",
    "tool_arg": "CANARY-TOOLARG-5a6f12",
    "tool_result": "CANARY-TOOLRESULT-c3e870",
    "exception": "CANARY-EXCEPTION-48b2d9",
    "email": "jane.doe.CANARY@example.com",
    "label": "CANARY customer Jane Doe",
}


@pytest.fixture(autouse=True)
def reset_global_client():
    """
    Reset the global Kivviq client after every test.
    Prevents state leaking between tests.
    """
    yield
    from kivviq._state import clear_default_client
    clear_default_client()


@pytest.fixture
def canaries():
    return dict(CANARIES)


class FakeHTTP:
    """Stands in for KivviqHTTPClient and records exactly what would be sent."""

    def __init__(self, fail=False):
        self.fail = fail
        self.calls = []
        self.api_key = "kvq_test"
        self.backend_url = "http://localhost:8000"

    def post(self, path, data, idempotent=False):
        # Serialise now, the way the real client does, so the test sees the
        # exact bytes that would leave the application.
        self.calls.append({"path": path, "body": json.dumps(data), "idempotent": idempotent})
        return None if self.fail else {"accepted": len(data.get("events", []))}

    def close(self):
        pass

    @property
    def batches(self):
        return [json.loads(c["body"]) for c in self.calls]

    @property
    def events(self):
        return [e for b in self.batches for e in b["events"]]

    @property
    def raw(self):
        return "\n".join(c["body"] for c in self.calls)

    def types(self):
        return [e["type"] for e in self.events]

    def of(self, event_type):
        return [e for e in self.events if e["type"] == event_type]


@pytest.fixture
def http():
    return FakeHTTP()


@pytest.fixture
def schema_validator():
    import jsonschema

    schema = json.loads(SCHEMA_PATH.read_text())
    validator = jsonschema.Draft202012Validator(schema)

    def validate(events):
        """Raise if the events, as one batch, would be rejected by the contract."""
        errors = list(validator.iter_errors({"schema_version": 1, "events": copy.deepcopy(events)}))
        assert not errors, [e.message[:200] for e in errors[:3]]

    return validate
