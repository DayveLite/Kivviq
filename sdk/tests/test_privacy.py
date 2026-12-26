"""
Privacy: nothing a customer's end user said may reach Kivviq.

Every test plants unique canary strings in prompts, system prompts, model
replies, tool arguments, tool results, exception messages and labels, runs a
realistic traced agent, and then searches everything the SDK sent or logged.
One canary anywhere fails the test.
"""

import asyncio
import json
import logging
import re
import sys
import types
from pathlib import Path
from types import SimpleNamespace as NS

import pytest

import kivviq
from kivviq import Kivviq, tool
from kivviq.event import EventType


def _install_openai(monkeypatch, canaries, raises=None):
    for name in ("openai", "openai.resources", "openai.resources.chat", "openai.resources.chat.completions"):
        monkeypatch.setitem(sys.modules, name, types.ModuleType(name))

    def create(self, **kwargs):
        if raises is not None:
            raise raises
        return NS(
            model="gpt-4o-mini-2024-07-18",
            usage=NS(prompt_tokens=100, completion_tokens=50),
            choices=[NS(finish_reason="tool_calls", message=NS(
                content=canaries["response"],
                tool_calls=[NS(function=NS(name="lookup", arguments=json.dumps({"q": canaries["tool_arg"]})))]))],
        )

    cls = type("Completions", (), {"create": create})
    sys.modules["openai.resources.chat.completions"].Completions = cls
    inst = cls()
    inst._client = NS(base_url="https://api.openai.com/v1/")
    return inst


@pytest.fixture
def client(http):
    c = Kivviq(api_key="kvq_x", environment="production")
    c._http = http
    return c


def assert_clean(http, canaries, caplog=None):
    haystack = http.raw
    if caplog is not None:
        haystack += "\n" + caplog.text + "\n".join(
            "%r %r" % (r.msg, r.args) for r in caplog.records)
    for name, value in canaries.items():
        assert value not in haystack, "canary '%s' leaked" % name


def test_realistic_agent_leaks_nothing(client, http, canaries, monkeypatch, caplog, schema_validator):
    llm = _install_openai(monkeypatch, canaries)

    @tool("web_search")
    def search(query):
        return "results about " + canaries["tool_result"]

    @client.trace
    def support_agent(user_message):
        llm.create(model="gpt-4o-mini",
                   messages=[{"role": "system", "content": canaries["system"]},
                             {"role": "user", "content": user_message}],
                   tools=[{"type": "function", "function": {"name": "lookup"}}])
        search(canaries["tool_arg"])
        return canaries["response"]

    with caplog.at_level(logging.DEBUG):
        support_agent(canaries["prompt"] + " " + canaries["email"])

    assert {EventType.AGENT_START, EventType.LLM_REQUEST, EventType.LLM_RESPONSE,
            EventType.TOOL_START, EventType.TOOL_END, EventType.AGENT_END} <= set(http.types())
    schema_validator(http.events)
    assert_clean(http, canaries, caplog)


def test_failures_leak_nothing(client, http, canaries, monkeypatch, caplog):
    class ProviderError(Exception):
        status_code = 500

    llm = _install_openai(monkeypatch, canaries,
                          raises=ProviderError("%s %s" % (canaries["prompt"], canaries["exception"])))

    @tool("lookup")
    def lookup(arg):
        raise ValueError("%s %s" % (arg, canaries["exception"]))

    @client.trace
    def agent():
        try:
            llm.create(model="gpt-4o-mini", messages=[{"role": "user", "content": canaries["prompt"]}])
        except ProviderError:
            pass
        lookup(canaries["tool_arg"])

    with caplog.at_level(logging.DEBUG):
        with pytest.raises(ValueError):
            agent()
    assert http.of(EventType.AGENT_END)[0]["status"] == "error"
    assert len(http.of(EventType.ERROR)) >= 2
    assert_clean(http, canaries, caplog)


def test_private_labels_are_replaced_everywhere(client, http, canaries, monkeypatch, caplog):
    from kivviq import sanitize
    sanitize._warned.clear()
    _install_openai(monkeypatch, canaries)
    with caplog.at_level(logging.DEBUG):
        run = client.start_run(canaries["label"], metadata={"customer": canaries["email"]})
        with run.tool(canaries["email"]):
            pass
        run.record_llm_call("x", canaries["label"], 0, 0)
        run.log(canaries["prompt"])
        run.end(status="error", error=ValueError(canaries["exception"]), error_message=canaries["exception"])
    assert_clean(http, canaries, caplog)


def test_async_agents_leak_nothing(client, http, canaries):
    @tool("fetch")
    async def fetch(url):
        return canaries["tool_result"]

    @client.trace
    async def agent(prompt):
        await fetch(canaries["tool_arg"])
        raise RuntimeError(canaries["exception"])

    with pytest.raises(RuntimeError):
        asyncio.run(agent(canaries["prompt"]))
    assert_clean(http, canaries)


def test_the_http_body_is_pure_metadata(client, http, canaries, monkeypatch):
    """Look at the bytes themselves: every string value must be a known-safe kind."""
    llm = _install_openai(monkeypatch, canaries)

    @client.trace
    def agent():
        llm.create(model="gpt-4o-mini", messages=[{"role": "user", "content": canaries["prompt"]}])

    agent()
    safe_value = re.compile(r"^[A-Za-z0-9_.:/\-]{1,64}$|^\d{4}-\d{2}-\d{2}T[\d:.]+Z$")
    for event in http.events:
        for key, value in event.items():
            if isinstance(value, str):
                assert safe_value.match(value), "%s has an unexpected string value" % key


def test_no_api_accepts_free_text(client):
    """The public surface has no place to put a message."""
    import inspect
    from kivviq.run import Run
    for func in (Run.tool, Run.retry, Run.end, Run.record_llm_call, Run.record_tool_call):
        names = set(inspect.signature(func).parameters)
        assert not (names & {"message", "text", "prompt", "response", "payload", "data", "content", "metadata"}), \
            (func.__name__, names)


FORBIDDEN_LITERALS = re.compile(
    r"""["'](messages|system_prompt|system|prompt|prompts|arguments|args|text|input|inputs|output|outputs|"""
    r"""response|completion|payload)["']"""
)


# Lines that name a content-bearing container but only COUNT what is inside it.
# Nothing read here is stored or sent. Editing any of these lines re-triggers
# the guard, so a change gets a fresh review.
ALLOWED_LINES = {
    ("bedrock/hook.py", 'message = get_field(get_field(response, "output"), "message")'):
        "Bedrock: counts toolUse blocks in the reply to fill tool_calls_requested_count",
}


def test_hooks_never_read_content_fields():
    """
    Static guard: the integration code must not even name the fields that hold
    private content. A new hook that tries to read them fails this test.
    """
    root = Path(kivviq.__file__).parent / "integrations"
    offenders = []
    for path in root.rglob("*.py"):
        for number, line in enumerate(path.read_text().splitlines(), 1):
            code = line.split("#", 1)[0]
            if (path.parent.name + "/" + path.name, code.strip()) in ALLOWED_LINES:
                continue
            if FORBIDDEN_LITERALS.search(code) and not code.strip().startswith(('"""', "'''")):
                offenders.append("%s:%d: %s" % (path.name, number, line.strip()))
    assert not offenders, "\n".join(offenders)
