"""@trace: one run per call, exceptions always re-raised, nothing about arguments or results recorded."""

import asyncio

import pytest

from kivviq import Kivviq, trace
from kivviq.event import EventType
from kivviq.integrations.context import get_current_run


@pytest.fixture
def client(http):
    c = Kivviq(api_key="kvq_x")
    c._http = http
    return c


class TestSync:

    def test_success_is_one_run(self, client, http):
        @client.trace
        def agent_one():
            return 42
        assert agent_one() == 42
        assert http.types() == [EventType.AGENT_START, EventType.AGENT_END]
        assert http.of(EventType.AGENT_START)[0]["agent_name"] == "agent_one"
        assert http.of(EventType.AGENT_END)[0]["status"] == "success"

    def test_exception_is_reraised_and_recorded_by_category(self, client, http, canaries):
        @client.trace
        def failing():
            raise ValueError(canaries["exception"])
        with pytest.raises(ValueError):
            failing()
        end = http.of(EventType.AGENT_END)[0]
        assert end["status"] == "error" and end["error_category"] == "validation"
        assert canaries["exception"] not in http.raw

    def test_arguments_and_return_value_are_never_recorded(self, client, http, canaries):
        @client.trace
        def agent(question, secret=None):
            return canaries["response"]
        agent(canaries["prompt"], secret=canaries["tool_arg"])
        for value in (canaries["prompt"], canaries["tool_arg"], canaries["response"]):
            assert value not in http.raw

    def test_current_run_is_cleared_afterwards(self, client):
        seen = {}

        @client.trace
        def agent():
            seen["inside"] = get_current_run()
        agent()
        assert seen["inside"] is not None
        assert get_current_run() is None

    def test_keyboard_interrupt_is_cancelled(self, client, http):
        @client.trace
        def agent():
            raise KeyboardInterrupt()
        with pytest.raises(KeyboardInterrupt):
            agent()
        assert http.of(EventType.AGENT_END)[0]["status"] == "cancelled"

    def test_each_call_is_a_new_run(self, client, http):
        @client.trace
        def agent():
            pass
        agent(); agent()
        assert len({e["run_id"] for e in http.events}) == 2

    def test_runs_normally_with_no_client(self, monkeypatch):
        monkeypatch.delenv("KIVVIQ_API_KEY", raising=False)

        @trace
        def agent():
            return "ok"
        assert agent() == "ok"

    def test_preserves_function_metadata(self, client):
        @client.trace
        def documented():
            """Docs."""
        assert documented.__name__ == "documented" and documented.__doc__ == "Docs."


class TestAsync:

    def test_async_success(self, client, http):
        @client.trace
        async def agent():
            await asyncio.sleep(0)
            return "done"
        assert asyncio.run(agent()) == "done"
        assert http.of(EventType.AGENT_END)[0]["status"] == "success"

    def test_async_exception(self, client, http, canaries):
        @client.trace
        async def agent():
            raise RuntimeError(canaries["exception"])
        with pytest.raises(RuntimeError):
            asyncio.run(agent())
        assert http.of(EventType.AGENT_END)[0]["status"] == "error"
        assert canaries["exception"] not in http.raw

    def test_async_cancellation_is_cancelled_not_error(self, client, http):
        @client.trace
        async def agent():
            await asyncio.sleep(10)

        async def main():
            task = asyncio.ensure_future(agent())
            await asyncio.sleep(0.01)
            task.cancel()
            with pytest.raises(asyncio.CancelledError):
                await task

        asyncio.run(main())
        assert http.of(EventType.AGENT_END)[0]["status"] == "cancelled"

    def test_tool_decorator_in_async_agent(self, client, http):
        from kivviq import tool

        @tool("lookup")
        async def lookup():
            return "x"

        @client.trace
        async def agent():
            return await lookup()
        asyncio.run(agent())
        assert http.of(EventType.TOOL_END)[0]["tool_name"] == "lookup"


class TestToolDecorator:

    def test_records_only_name_duration_and_status(self, client, http, canaries):
        from kivviq import tool

        @tool("web_search")
        def search(query):
            return canaries["tool_result"] + query

        @client.trace
        def agent():
            return search(canaries["tool_arg"])
        agent()
        end = http.of(EventType.TOOL_END)[0]
        assert end["tool_name"] == "web_search" and end["status"] == "success"
        assert canaries["tool_arg"] not in http.raw and canaries["tool_result"] not in http.raw

    def test_bare_decorator_uses_the_function_name(self, client, http):
        from kivviq import tool

        @tool
        def lookup_order():
            pass

        @client.trace
        def agent():
            lookup_order()
        agent()
        assert http.of(EventType.TOOL_END)[0]["tool_name"] == "lookup_order"

    def test_outside_a_run_it_just_runs(self):
        from kivviq import tool

        @tool("x")
        def f():
            return 7
        assert f() == 7
