"""
Provider hooks, run against fake provider SDKs.

Every fake request and response is stuffed with canary strings (prompts,
system prompts, completions, tool arguments). The hooks must record the model,
token counts, stop reason and tool counts, and nothing else.

These prove our wrapping logic. They do NOT prove the real provider packages
are shaped exactly like the fakes: run a live check with real keys before
relying on a provider.
"""

import importlib
import json
import sys
import types
from types import SimpleNamespace as NS

import pytest

from kivviq.event import EventType
from kivviq.integrations import base
from kivviq.run import Run


def install_fake(monkeypatch, dotted_module, class_name, method, impl):
    parts = dotted_module.split(".")
    for i in range(1, len(parts) + 1):
        name = ".".join(parts[:i])
        if name not in sys.modules:
            monkeypatch.setitem(sys.modules, name, types.ModuleType(name))
    cls = type(class_name, (), {})
    setattr(cls, method, impl)
    setattr(sys.modules[dotted_module], class_name, cls)
    return cls


def hook_for(module, cls_name, run):
    return getattr(importlib.import_module(module), cls_name)(run)


def tool_args(c):
    return {"q": c["tool_arg"]}


def build_cases(c):
    """provider name -> everything needed to exercise its hook."""
    msgs = [{"role": "system", "content": c["system"]}, {"role": "user", "content": c["prompt"]}]
    tools = [{"type": "function", "function": {"name": "lookup", "description": c["tool_arg"]}}, {"name": "b"}]
    return {
        "openai": dict(
            dotted="openai.resources.chat.completions", cls="Completions", method="create",
            hook=("kivviq.integrations.openai.hook", "OpenAIHook"),
            call=lambda inst: inst.create(model="gpt-4o-mini", messages=msgs, tools=tools),
            make_instance=lambda cls: _with(cls, _client=NS(base_url="https://api.openai.com/v1/")),
            response=NS(
                model="gpt-4o-mini-2024-07-18",
                usage=NS(prompt_tokens=11, completion_tokens=22),
                choices=[NS(finish_reason="tool_calls", message=NS(
                    content=c["response"],
                    tool_calls=[NS(function=NS(name="lookup", arguments=json.dumps(tool_args(c))))]))],
            ),
            expect=dict(provider="openai", model="gpt-4o-mini-2024-07-18", tokens_in=11, tokens_out=22,
                        stop_reason="tool_use", tools_available_count=2, tool_calls_requested_count=1),
        ),
        "anthropic": dict(
            dotted="anthropic.resources.messages", cls="Messages", method="create",
            hook=("kivviq.integrations.anthropic.hook", "AnthropicHook"),
            call=lambda inst: inst.create(model="claude-sonnet-4-5-20250929", messages=msgs,
                                          system=c["system"], tools=tools),
            make_instance=lambda cls: cls(),
            response=NS(
                model="claude-sonnet-4-5-20250929", stop_reason="tool_use",
                usage=NS(input_tokens=11, output_tokens=22),
                content=[NS(type="text", text=c["response"]),
                         NS(type="tool_use", id="t1", name="lookup", input=tool_args(c))],
            ),
            expect=dict(provider="anthropic", model="claude-sonnet-4-5-20250929", tokens_in=11, tokens_out=22,
                        stop_reason="tool_use", tools_available_count=2, tool_calls_requested_count=1),
        ),
        "gemini": dict(
            dotted="google.genai.models", cls="Models", method="generate_content",
            hook=("kivviq.integrations.gemini.hook", "GeminiHook"),
            call=lambda inst: inst.generate_content(
                model="gemini-2.0-flash", contents=c["prompt"],
                config=NS(system_instruction=c["system"], tools=[1, 2])),
            make_instance=lambda cls: cls(),
            response=NS(
                model_version="gemini-2.0-flash", text=c["response"],
                function_calls=[NS(id=None, name="lookup", args=tool_args(c))],
                usage_metadata=NS(prompt_token_count=11, candidates_token_count=22),
                candidates=[NS(finish_reason="STOP")],
            ),
            expect=dict(provider="gemini", model="gemini-2.0-flash", tokens_in=11, tokens_out=22,
                        stop_reason="stop", tools_available_count=2, tool_calls_requested_count=1),
        ),
        "mistral": dict(
            dotted="mistralai.chat", cls="Chat", method="complete",
            hook=("kivviq.integrations.mistral.hook", "MistralHook"),
            call=lambda inst: inst.complete(model="mistral-small-latest", messages=msgs, tools=tools),
            make_instance=lambda cls: cls(),
            response=NS(
                model="mistral-small-latest", usage=NS(prompt_tokens=11, completion_tokens=22),
                choices=[NS(finish_reason="tool_calls", message=NS(
                    content=c["response"],
                    tool_calls=[NS(id="1", function=NS(name="lookup", arguments=c["tool_arg"]))]))],
            ),
            expect=dict(provider="mistral", model="mistral-small-latest", tokens_in=11, tokens_out=22,
                        stop_reason="tool_use", tools_available_count=2, tool_calls_requested_count=1),
        ),
        "ollama": dict(
            dotted="ollama", cls="Client", method="chat",
            hook=("kivviq.integrations.ollama.hook", "OllamaHook"),
            call=lambda inst: inst.chat(model="llama3.1:8b", messages=msgs, tools=tools),
            make_instance=lambda cls: cls(),
            response=NS(
                model="llama3.1:8b", prompt_eval_count=11, eval_count=22, done_reason="stop",
                message=NS(content=c["response"],
                           tool_calls=[NS(function=NS(name="lookup", arguments=tool_args(c)))]),
            ),
            expect=dict(provider="ollama", model="llama3.1:8b", tokens_in=11, tokens_out=22,
                        stop_reason="stop", tools_available_count=2, tool_calls_requested_count=1),
        ),
        "bedrock": dict(
            dotted="botocore.client", cls="BaseClient", method="_make_api_call",
            hook=("kivviq.integrations.bedrock.hook", "BedrockHook"),
            call=lambda inst: inst._make_api_call("Converse", {
                "modelId": "anthropic.claude-3-5-sonnet-20241022-v2:0",
                "messages": msgs, "system": [{"text": c["system"]}],
                "toolConfig": {"tools": [{"toolSpec": {"name": "lookup", "description": c["tool_arg"]}}]},
            }),
            make_instance=lambda cls: cls(),
            response={
                "output": {"message": {"content": [
                    {"text": c["response"]},
                    {"toolUse": {"toolUseId": "1", "name": "lookup", "input": tool_args(c)}},
                ]}},
                "usage": {"inputTokens": 11, "outputTokens": 22}, "stopReason": "tool_use",
            },
            expect=dict(provider="bedrock", model="anthropic.claude-3-5-sonnet-20241022-v2:0", tokens_in=11,
                        tokens_out=22, stop_reason="tool_use", tools_available_count=1,
                        tool_calls_requested_count=1),
        ),
    }


def _with(cls, **attrs):
    inst = cls()
    for k, v in attrs.items():
        setattr(inst, k, v)
    return inst


PROVIDER_NAMES = ["openai", "anthropic", "gemini", "mistral", "ollama", "bedrock"]


def _setup(monkeypatch, case, http, canaries, raises=None):
    state = {"calls": 0}

    def impl(self, *args, **kwargs):
        state["calls"] += 1
        if raises is not None:
            raise raises
        return case["response"]

    cls = install_fake(monkeypatch, case["dotted"], case["cls"], case["method"], impl)
    run = Run(http_client=http, agent_name="agent")
    hook = hook_for(*case["hook"], run)
    assert hook.install() is True
    return cls, run, hook, state


@pytest.mark.parametrize("name", PROVIDER_NAMES)
def test_records_metadata_only(name, monkeypatch, http, canaries, schema_validator):
    case = build_cases(canaries)[name]
    cls, run, hook, state = _setup(monkeypatch, case, http, canaries)
    try:
        result = case["call"](case["make_instance"](cls))
    finally:
        hook.uninstall()
    run.end()

    assert result is case["response"]  # the developer gets the provider's answer untouched
    assert state["calls"] == 1
    req, res = http.of(EventType.LLM_REQUEST)[0], http.of(EventType.LLM_RESPONSE)[0]
    exp = case["expect"]
    assert req["provider"] == exp["provider"] and req["model"] == exp["model"]
    assert req["tools_available_count"] == exp["tools_available_count"]
    assert res["tokens_in"] == exp["tokens_in"] and res["tokens_out"] == exp["tokens_out"]
    assert res["tokens_total"] == 33
    assert res["stop_reason"] == exp["stop_reason"]
    assert res["tool_calls_requested_count"] == exp["tool_calls_requested_count"]
    assert res["status"] == "success"
    schema_validator(http.events)
    for value in canaries.values():
        assert value not in http.raw


@pytest.mark.parametrize("name", PROVIDER_NAMES)
def test_provider_errors_are_recorded_by_category_and_reraised(name, monkeypatch, http, canaries):
    class RateLimitError(Exception):
        status_code = 429

    boom = RateLimitError(canaries["exception"])
    case = build_cases(canaries)[name]
    cls, run, hook, state = _setup(monkeypatch, case, http, canaries, raises=boom)
    try:
        with pytest.raises(RateLimitError) as caught:
            case["call"](case["make_instance"](cls))
    finally:
        hook.uninstall()
    run.end()

    assert caught.value is boom  # the provider's own exception, untouched
    res = http.of(EventType.LLM_RESPONSE)[0]
    assert res["status"] == "error" and res["error_category"] == "rate_limit" and res["error_code"] == "429"
    assert len(http.of(EventType.ERROR)) == 1
    for value in canaries.values():
        assert value not in http.raw


@pytest.mark.parametrize("name", PROVIDER_NAMES)
def test_uninstall_restores_the_original_method(name, monkeypatch, http, canaries):
    case = build_cases(canaries)[name]
    cls, run, hook, state = _setup(monkeypatch, case, http, canaries)
    wrapped = getattr(cls, case["method"])
    hook.uninstall()
    assert getattr(cls, case["method"]) is not wrapped
    case["call"](case["make_instance"](cls))
    run.end()
    assert http.of(EventType.LLM_REQUEST) == []  # nothing recorded after uninstall


def test_nested_wrappers_record_once(monkeypatch, http, canaries):
    case = build_cases(canaries)["anthropic"]
    cls, run, hook, state = _setup(monkeypatch, case, http, canaries)
    inner = getattr(cls, case["method"])

    def outer(self, *a, **k):  # a framework layer calling the wrapped method
        return inner(self, *a, **k)

    # Simulate two Kivviq wrappers stacked on each other.
    hook2 = hook_for(*case["hook"], run)
    setattr(cls, case["method"], outer)
    hook2.install()
    try:
        case["call"](case["make_instance"](cls))
    finally:
        hook2.uninstall()
        hook.uninstall()
    run.end()
    assert len(http.of(EventType.LLM_REQUEST)) == 1


class TestOpenAICompatible:

    @pytest.mark.parametrize("base_url,expected", [
        ("https://api.deepseek.com/v1", "deepseek"),
        ("https://api.groq.com/openai/v1", "groq"),
        ("https://openrouter.ai/api/v1", "openrouter"),
        ("http://localhost:11434/v1", "ollama"),
        ("https://my-resource.openai.azure.com/openai", "azure_openai"),
        ("https://api.openai.com/v1/", "openai"),
        ("https://llm.internal.example/v1", "openai"),
        (None, "openai"),
    ])
    def test_provider_from_base_url(self, base_url, expected):
        from kivviq.integrations.openai.hook import _provider_from_base_url
        assert _provider_from_base_url(base_url) == expected

    def test_event_provider_follows_the_client(self, monkeypatch, http, canaries):
        case = build_cases(canaries)["openai"]
        cls, run, hook, state = _setup(monkeypatch, case, http, canaries)
        try:
            inst = _with(cls, _client=NS(base_url="https://api.deepseek.com/v1"))
            case["call"](inst)
        finally:
            hook.uninstall()
        run.end()
        assert http.of(EventType.LLM_REQUEST)[0]["provider"] == "deepseek"


class TestBedrockOnlyRecordsConverse:

    def test_other_aws_calls_are_ignored(self, monkeypatch, http, canaries):
        case = build_cases(canaries)["bedrock"]
        cls, run, hook, state = _setup(monkeypatch, case, http, canaries)
        try:
            cls()._make_api_call("ListFoundationModels", {})
        finally:
            hook.uninstall()
        run.end()
        assert http.of(EventType.LLM_REQUEST) == []


class TestLangChain:

    def test_tool_calls_record_name_duration_and_status_only(self, http, canaries, schema_validator):
        from kivviq.integrations.langchain import KivviqCallbackHandler
        run = Run(http_client=http, agent_name="agent")
        handler = KivviqCallbackHandler(run)
        handler.on_tool_start({"name": "lookup"}, canaries["tool_arg"], run_id="r1")
        handler.on_tool_end(canaries["tool_result"], run_id="r1")
        handler.on_tool_start({"name": "other"}, canaries["tool_arg"], run_id="r2")
        handler.on_tool_error(ValueError(canaries["exception"]), run_id="r2")
        run.end()
        ends = http.of(EventType.TOOL_END)
        assert [(e["tool_name"], e["status"]) for e in ends] == [("lookup", "success"), ("other", "error")]
        schema_validator(http.events)
        for value in canaries.values():
            assert value not in http.raw

    def test_does_nothing_outside_a_run(self, canaries):
        from kivviq.integrations.langchain import KivviqCallbackHandler
        handler = KivviqCallbackHandler()
        handler.on_tool_start({"name": "x"}, canaries["tool_arg"], run_id="r")
        handler.on_tool_end("out", run_id="r")  # no run, no error
