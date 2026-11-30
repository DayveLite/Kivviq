"""
Tests for the provider-independent layer, run against fake provider SDKs.
These prove our wrapping logic. They do NOT prove the real anthropic /
google-genai packages are shaped exactly like the fakes: run the live check
in the README with real keys before relying on them.
"""

import sys
import types
from types import SimpleNamespace as NS

import pytest

from kivviq.integrations.normalize import build_llm_payload, clip, describe_tools


class FakeRun:
    def __init__(self):
        self.events = []

    def _log_event(self, event_type, name, payload=None):
        self.events.append({"type": event_type, "name": name, "payload": payload})
        return True


def _install_fake(monkeypatch, dotted_module, class_name, method):
    """Create a fake module tree such as anthropic.resources.messages."""
    parts = dotted_module.split(".")
    for i in range(1, len(parts) + 1):
        name = ".".join(parts[:i])
        if name not in sys.modules:
            monkeypatch.setitem(sys.modules, name, types.ModuleType(name))
    cls = type(class_name, (), {"calls": 0})
    setattr(sys.modules[dotted_module], class_name, cls)
    setattr(cls, method, method_impl(cls))
    return cls


def method_impl(cls):
    def impl(self, **kwargs):
        cls.calls += 1
        if kwargs.get("boom"):
            raise RuntimeError("provider exploded")
        return cls.response
    return impl


# ── normalize ────────────────────────────────────

def test_clip_marks_truncation():
    out = clip("x" * 20, 10)
    assert out.startswith("x" * 10) and "truncated 10" in out


def test_payload_is_json_safe_and_totals_tokens():
    payload = build_llm_payload(
        provider="p", model="m", tokens_in=3, tokens_out=4, response=object()
    )
    assert payload["tokens_total"] == 7
    assert isinstance(payload["response"], str)


def test_binary_blocks_are_never_recorded():
    payload = build_llm_payload(
        provider="p",
        messages=[{"role": "user", "content": [
            {"type": "image", "source": {"data": "A" * 5000}},
            {"type": "text", "text": "hi"},
        ]}],
    )
    blocks = payload["messages"][0]["content"]
    assert blocks[0] == {"type": "image", "omitted": True}
    assert blocks[1]["text"] == "hi"


def test_describe_tools_handles_dicts_and_functions():
    def lookup_order(order_id: str):
        """Find an order."""

    names = [t["name"] for t in describe_tools([
        {"name": "a", "description": "d"},
        {"type": "function", "function": {"name": "b"}},
        lookup_order,
    ])]
    assert names == ["a", "b", "lookup_order"]


def test_error_is_recorded_with_type():
    payload = build_llm_payload(provider="p", error=ValueError("bad"))
    assert payload["error"] == {"type": "ValueError", "message": "bad"}


# ── anthropic ────────────────────────────────────

def _anthropic_response():
    return NS(
        model="claude-test",
        stop_reason="tool_use",
        usage=NS(input_tokens=11, output_tokens=5),
        content=[
            NS(type="text", text="Checking."),
            NS(type="tool_use", id="tu_1", name="lookup_order", input={"order_id": "A1"}),
        ],
    )


def test_anthropic_call_is_normalized(monkeypatch):
    from kivviq.integrations.anthropic.hook import AnthropicHook

    cls = _install_fake(monkeypatch, "anthropic.resources.messages", "Messages", "create")
    cls.response = _anthropic_response()
    run = FakeRun()
    hook = AnthropicHook(run)
    assert hook.install() is True

    result = cls().create(
        model="claude-test",
        system="You are support.",
        messages=[{"role": "user", "content": "Where is A1?"}],
        tools=[{"name": "lookup_order", "description": "Find order"}],
    )

    assert result is cls.response  # developer gets the original object back
    assert len(run.events) == 1
    ev = run.events[0]
    assert ev["type"] == "LLM_CALL" and ev["name"] == "anthropic/claude-test"
    p = ev["payload"]
    assert p["provider"] == "anthropic"
    assert p["system_prompt"] == "You are support."
    assert p["tokens_in"] == 11 and p["tokens_total"] == 16
    assert p["tool_calls_requested"][0]["arguments"] == {"order_id": "A1"}
    assert p["tools_available"][0]["name"] == "lookup_order"
    assert p["response"] == "Checking."


def test_provider_exception_is_recorded_and_reraised(monkeypatch):
    from kivviq.integrations.anthropic.hook import AnthropicHook

    cls = _install_fake(monkeypatch, "anthropic.resources.messages", "Messages", "create")
    cls.response = None
    run = FakeRun()
    AnthropicHook(run).install()

    with pytest.raises(RuntimeError, match="provider exploded"):
        cls().create(model="m", messages=[], boom=True)

    assert run.events[0]["payload"]["error"]["type"] == "RuntimeError"


def test_telemetry_failure_never_breaks_the_call(monkeypatch):
    from kivviq.integrations.anthropic.hook import AnthropicHook

    cls = _install_fake(monkeypatch, "anthropic.resources.messages", "Messages", "create")
    cls.response = _anthropic_response()

    class BrokenRun:
        def _log_event(self, *a, **k):
            raise ConnectionError("backend down")

    AnthropicHook(BrokenRun()).install()
    assert cls().create(model="m", messages=[]) is cls.response


def test_uninstall_restores_original(monkeypatch):
    from kivviq.integrations.anthropic.hook import AnthropicHook

    cls = _install_fake(monkeypatch, "anthropic.resources.messages", "Messages", "create")
    cls.response = _anthropic_response()
    original = cls.create
    hook = AnthropicHook(FakeRun())
    hook.install()
    assert cls.create is not original
    hook.uninstall()
    assert cls.create is original


def test_nested_wrappers_record_once(monkeypatch):
    from kivviq.integrations.anthropic.hook import AnthropicHook

    cls = _install_fake(monkeypatch, "anthropic.resources.messages", "Messages", "create")
    cls.response = _anthropic_response()
    run_a, run_b = FakeRun(), FakeRun()
    AnthropicHook(run_a).install()
    AnthropicHook(run_b).install()  # e.g. a traced function inside a traced function

    cls().create(model="m", messages=[])

    assert len(run_a.events) + len(run_b.events) == 1


def test_missing_sdk_returns_false_without_raising(monkeypatch):
    from kivviq.integrations.anthropic.hook import AnthropicHook

    monkeypatch.setitem(sys.modules, "anthropic", None)  # forces ImportError
    assert AnthropicHook(FakeRun()).install() is False


# ── gemini ───────────────────────────────────────

def test_gemini_call_is_normalized(monkeypatch):
    from kivviq.integrations.gemini.hook import GeminiHook

    cls = _install_fake(monkeypatch, "google.genai.models", "Models", "generate_content")
    cls.response = NS(
        text="Your order shipped.",
        model_version="gemini-test",
        function_calls=[NS(id=None, name="lookup_order", args={"order_id": "A1"})],
        usage_metadata=NS(prompt_token_count=20, candidates_token_count=6),
        candidates=[NS(finish_reason="STOP")],
    )
    run = FakeRun()
    assert GeminiHook(run).install() is True

    cls().generate_content(
        model="gemini-test",
        contents="Where is A1?",
        config=NS(system_instruction="Be brief.", tools=[
            NS(function_declarations=[NS(name="lookup_order", description="Find order")])
        ]),
    )

    p = run.events[0]["payload"]
    assert p["provider"] == "gemini"
    assert p["messages"] == [{"role": "user", "content": "Where is A1?"}]
    assert p["system_prompt"] == "Be brief."
    assert p["tokens_total"] == 26
    assert p["tools_available"][0]["name"] == "lookup_order"
    assert p["tool_calls_requested"][0]["name"] == "lookup_order"
