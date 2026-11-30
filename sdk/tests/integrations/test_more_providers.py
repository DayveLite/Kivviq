"""
Tests for the Mistral, Ollama and Bedrock hooks, OpenAI-compatible provider
labels, and the LangChain handler. They use fake provider modules, so they
prove our wrapping logic, not that the real packages match the fakes.
"""

import sys
import types
from types import SimpleNamespace as NS

import pytest

from kivviq.integrations import context
from kivviq.integrations.langchain import KivviqCallbackHandler
from kivviq.integrations.openai.hook import _provider_from_base_url


class FakeRun:
    def __init__(self):
        self.events = []

    def _log_event(self, event_type, name, payload=None):
        self.events.append({"type": event_type, "name": name, "payload": payload})
        return True


def fake_class(monkeypatch, module, class_name, method, impl):
    parts = module.split(".")
    for i in range(1, len(parts) + 1):
        name = ".".join(parts[:i])
        if name not in sys.modules:
            monkeypatch.setitem(sys.modules, name, types.ModuleType(name))
    cls = type(class_name, (), {method: impl})
    setattr(sys.modules[module], class_name, cls)
    return cls


# ── OpenAI-compatible labels ─────────────────────

@pytest.mark.parametrize("url,expected", [
    ("https://api.deepseek.com/v1/", "deepseek"),
    ("https://api.mistral.ai/v1", "mistral"),
    ("https://api.groq.com/openai/v1", "groq"),
    ("http://localhost:11434/v1", "ollama"),
    ("https://my-res.openai.azure.com/openai", "azure-openai"),
    ("https://api.openai.com/v1/", "openai"),
    (None, "openai"),
    ("not a url", "openai"),
])
def test_openai_compatible_provider_labels(url, expected):
    assert _provider_from_base_url(url) == expected


def test_openai_hook_labels_compatible_provider():
    from kivviq.integrations.openai.hook import _capture_llm_call
    run = FakeRun()
    _capture_llm_call(run=run, kwargs={"model": "deepseek-chat", "messages": []},
                      response=None, error=None, duration_ms=5,
                      base_url="https://api.deepseek.com")
    assert run.events[0]["name"] == "deepseek/deepseek-chat"
    assert run.events[0]["payload"]["provider"] == "deepseek"


# ── mistral ──────────────────────────────────────

def test_mistral_call_is_normalized(monkeypatch):
    from kivviq.integrations.mistral.hook import MistralHook
    resp = NS(model="mistral-small", usage=NS(prompt_tokens=8, completion_tokens=3),
              choices=[NS(finish_reason="stop", message=NS(
                  content=[NS(text="Hel"), NS(text="lo")],
                  tool_calls=[NS(id="c1", function=NS(name="lookup", arguments='{"id": 1}'))]))])
    cls = fake_class(monkeypatch, "mistralai.chat", "Chat", "complete", lambda self, **kw: resp)
    run = FakeRun()
    assert MistralHook(run).install() is True
    assert cls().complete(model="mistral-small", messages=[{"role": "user", "content": "hi"}]) is resp
    p = run.events[0]["payload"]
    assert p["provider"] == "mistral" and p["response"] == "Hello"
    assert p["tokens_total"] == 11 and p["tool_calls_requested"][0]["name"] == "lookup"


# ── ollama ───────────────────────────────────────

def test_ollama_call_is_normalized(monkeypatch):
    from kivviq.integrations.ollama.hook import OllamaHook
    resp = {"model": "llama3", "message": {"content": "yo", "tool_calls": []},
            "prompt_eval_count": 4, "eval_count": 2, "done_reason": "stop"}
    cls = fake_class(monkeypatch, "ollama", "Client", "chat", lambda self, model="", messages=None, **kw: resp)
    run = FakeRun()
    assert OllamaHook(run).install() is True
    assert cls().chat("llama3", [{"role": "user", "content": "hi"}]) is resp  # positional args
    p = run.events[0]["payload"]
    assert p["model"] == "llama3" and p["response"] == "yo" and p["tokens_total"] == 6
    assert p["messages"][0]["content"] == "hi"


# ── bedrock ──────────────────────────────────────

def test_bedrock_records_only_converse(monkeypatch):
    from kivviq.integrations.bedrock.hook import BedrockHook
    converse = {
        "output": {"message": {"role": "assistant", "content": [
            {"text": "Sure."}, {"toolUse": {"toolUseId": "t1", "name": "lookup", "input": {"id": 1}}}]}},
        "usage": {"inputTokens": 9, "outputTokens": 4}, "stopReason": "tool_use",
    }

    def make_api_call(self, operation_name, api_params):
        return converse if operation_name == "Converse" else {"ok": True}

    cls = fake_class(monkeypatch, "botocore.client", "BaseClient", "_make_api_call", make_api_call)
    run = FakeRun()
    assert BedrockHook(run).install() is True

    cls()._make_api_call("ListBuckets", {})
    assert run.events == []  # unrelated AWS calls are ignored

    cls()._make_api_call("Converse", {
        "modelId": "anthropic.claude-test",
        "system": [{"text": "Be brief."}],
        "messages": [{"role": "user", "content": [{"text": "hi"}]}],
        "toolConfig": {"tools": [{"toolSpec": {"name": "lookup", "description": "Find"}}]},
    })
    p = run.events[0]["payload"]
    assert p["provider"] == "bedrock" and p["model"] == "anthropic.claude-test"
    assert p["system_prompt"] == "Be brief." and p["response"] == "Sure."
    assert p["tokens_total"] == 13 and p["tools_available"][0]["name"] == "lookup"
    assert p["tool_calls_requested"][0]["arguments"] == {"id": 1}


# ── langchain handler ────────────────────────────

def test_langchain_tool_call_is_recorded():
    run = FakeRun()
    h = KivviqCallbackHandler(run)
    h.on_tool_start({"name": "search"}, "cheap flights", run_id="r1")
    h.on_tool_end(NS(content="3 results"), run_id="r1")
    ev = run.events[0]
    assert ev["type"] == "TOOL_CALL" and ev["name"] == "search"
    assert ev["payload"]["input"] == "cheap flights" and ev["payload"]["output"] == "3 results"


def test_langchain_tool_error_is_recorded():
    run = FakeRun()
    h = KivviqCallbackHandler(run)
    h.on_tool_start({"name": "search"}, "q", run_id="r1")
    h.on_tool_error(TimeoutError("slow"), run_id="r1")
    assert run.events[0]["payload"]["error"] == "TimeoutError: slow"


def test_langchain_handler_does_nothing_outside_a_run():
    context.clear_current_run()
    h = KivviqCallbackHandler()
    h.on_tool_start({"name": "x"}, "q", run_id="r1")
    h.on_tool_end("out", run_id="r1")  # must not raise


def test_langchain_handler_finds_the_traced_run():
    run = FakeRun()
    context.set_current_run(run)
    try:
        h = KivviqCallbackHandler()
        h.on_tool_start({"name": "x"}, "q", run_id="r1")
        h.on_tool_end("out", run_id="r1")
        assert len(run.events) == 1
    finally:
        context.clear_current_run()


def test_install_and_uninstall_hooks_manage_current_run():
    from kivviq.integrations import install_hooks, uninstall_hooks
    run = FakeRun()
    hooks = install_hooks(run)
    assert context.get_current_run() is run
    uninstall_hooks(hooks)
    assert context.get_current_run() is None
