"""@trace must wrap async functions: the run covers the awaited body."""

import asyncio
from unittest.mock import MagicMock

import pytest

from kivviq import _state
from kivviq.client import Kivviq
from kivviq.trace import trace


def make_client():
    client = MagicMock()
    run = MagicMock()
    client.start_run.return_value = run
    return client, run


def test_standalone_trace_awaits_before_ending_the_run():
    client, run = make_client()
    _state.set_default_client(client)
    order = []
    run.end.side_effect = lambda **kw: order.append("end")

    @trace
    async def agent():
        order.append("start")
        await asyncio.sleep(0)
        order.append("finish")
        return 42

    assert asyncio.run(agent()) == 42
    assert order == ["start", "finish", "end"]
    run.end.assert_called_once_with(status="success")


def test_standalone_trace_records_async_errors_and_reraises():
    client, run = make_client()
    _state.set_default_client(client)

    @trace
    async def agent():
        await asyncio.sleep(0)
        raise ValueError("bad tool")

    with pytest.raises(ValueError, match="bad tool"):
        asyncio.run(agent())
    run.end.assert_called_once_with(status="error", error_message="ValueError: bad tool")


def test_client_trace_awaits_before_ending_the_run():
    k = Kivviq(api_key="kvq_test", backend_url="http://localhost:1")
    run = MagicMock()
    k.start_run = MagicMock(return_value=run)
    order = []
    run.end.side_effect = lambda **kw: order.append("end")

    @k.trace
    async def agent():
        await asyncio.sleep(0)
        order.append("body")
        return "ok"

    assert asyncio.run(agent()) == "ok"
    assert order == ["body", "end"]


def test_async_trace_runs_the_function_when_backend_is_down():
    client = MagicMock()
    client.start_run.return_value = None
    _state.set_default_client(client)

    @trace
    async def agent():
        return "still ran"

    assert asyncio.run(agent()) == "still ran"
