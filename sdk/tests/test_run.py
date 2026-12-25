"""Run: collects typed events, batches them, never raises."""

import time

import pytest

from kivviq.config import FLUSH_AT_EVENTS, MAX_BATCH_EVENTS
from kivviq.event import EventType
from kivviq.run import Run


def make_run(http, name="support-agent", environment=None):
    return Run(http_client=http, agent_name=name, environment=environment)


class TestLifecycle:

    def test_nothing_is_sent_until_the_run_ends(self, http):
        make_run(http)
        assert http.calls == []

    def test_end_sends_one_idempotent_batch(self, http, schema_validator):
        run = make_run(http, environment="staging")
        assert run.end(status="success") is True
        assert len(http.calls) == 1
        assert http.calls[0]["path"] == "/api/v1/telemetry/batch"
        assert http.calls[0]["idempotent"] is True
        assert http.types() == [EventType.AGENT_START, EventType.AGENT_END]
        schema_validator(http.events)

    def test_events_share_run_and_trace_ids(self, http):
        run = make_run(http)
        run.end()
        assert {e["run_id"] for e in http.events} == {run.run_id}
        assert {e["trace_id"] for e in http.events} == {run.trace_id}

    def test_agent_start_carries_name_and_environment(self, http):
        run = make_run(http, "billing-bot", "production")
        run.end()
        start = http.of(EventType.AGENT_START)[0]
        assert start["agent_name"] == "billing-bot" and start["environment"] == "production"

    def test_agent_end_has_status_and_duration(self, http):
        run = make_run(http)
        time.sleep(0.02)
        run.end(status="success")
        end = http.of(EventType.AGENT_END)[0]
        assert end["status"] == "success" and end["duration_ms"] >= 15

    def test_error_end_records_category_class_and_error_event(self, http):
        class RateLimitError(Exception):
            status_code = 429
        run = make_run(http)
        run.end(status="error", error=RateLimitError("secret"))
        err = http.of(EventType.ERROR)[0]
        assert err["category"] == "rate_limit" and err["exception_class"] == "RateLimitError"
        assert http.of(EventType.AGENT_END)[0]["error_category"] == "rate_limit"

    def test_cancelled_status(self, http):
        run = make_run(http)
        run.end(status="cancelled")
        assert http.of(EventType.AGENT_END)[0]["status"] == "cancelled"

    def test_unknown_status_becomes_error(self, http):
        run = make_run(http)
        run.end(status="banana")
        assert http.of(EventType.AGENT_END)[0]["status"] == "error"

    def test_ending_twice_does_nothing_the_second_time(self, http):
        run = make_run(http)
        assert run.end() is True
        assert run.end() is False
        assert len(http.of(EventType.AGENT_END)) == 1

    def test_bad_agent_name_is_replaced(self, http, canaries):
        run = make_run(http, canaries["label"])
        run.end()
        assert http.of(EventType.AGENT_START)[0]["agent_name"] == "unknown"
        assert canaries["label"] not in http.raw


class TestBatching:

    def test_flushes_when_the_buffer_fills(self, http):
        run = make_run(http)
        for i in range(FLUSH_AT_EVENTS):
            run.retry(attempt=1)
        assert len(http.calls) >= 1
        run.end()
        assert len(http.events) == FLUSH_AT_EVENTS + 2

    def test_batches_never_exceed_the_limit(self, http):
        run = make_run(http)
        for _ in range(MAX_BATCH_EVENTS * 2 + 7):
            run._buffer.append(dict(run._buffer[0]))
        run.flush()
        assert max(len(b["events"]) for b in http.batches) <= MAX_BATCH_EVENTS

    def test_failed_send_reports_false_and_never_raises(self):
        from tests.conftest import FakeHTTP
        failing = FakeHTTP(fail=True)
        run = make_run(failing)
        assert run.end() is False

    def test_http_exception_is_swallowed(self):
        class Exploding:
            def post(self, *a, **k):
                raise RuntimeError("network exploded")
        run = make_run(Exploding())
        assert run.end() is False


class TestTools:

    def test_tool_context_records_a_span_pair(self, http, schema_validator):
        run = make_run(http)
        with run.tool("web_search"):
            pass
        run.end()
        start, end = http.of(EventType.TOOL_START)[0], http.of(EventType.TOOL_END)[0]
        assert start["span_id"] == end["span_id"]
        assert end["status"] == "success" and end["tool_name"] == "web_search"
        assert end["parent_span_id"] == run.root_span_id
        schema_validator(http.events)

    def test_a_failing_tool_is_recorded_and_the_exception_propagates(self, http, canaries):
        run = make_run(http)
        with pytest.raises(ValueError):
            with run.tool("lookup"):
                raise ValueError(canaries["exception"])
        run.end()
        end = http.of(EventType.TOOL_END)[0]
        assert end["status"] == "error" and end["error_category"] == "tool_error"
        assert http.of(EventType.ERROR)[0]["exception_class"] == "ValueError"
        assert canaries["exception"] not in http.raw

    def test_tool_name_must_be_a_plain_label(self, http, canaries):
        run = make_run(http)
        with run.tool(canaries["label"]):
            pass
        run.end()
        assert http.of(EventType.TOOL_END)[0]["tool_name"] == "unknown"

    def test_llm_call_inside_a_tool_is_its_child(self, http):
        run = make_run(http)
        with run.tool("planner"):
            run.record_llm_call("openai", "gpt-4o", time.time(), time.perf_counter())
        run.end()
        tool_span = http.of(EventType.TOOL_START)[0]["span_id"]
        assert http.of(EventType.LLM_REQUEST)[0]["parent_span_id"] == tool_span


class TestLLMCalls:

    def test_success_records_request_and_response(self, http, schema_validator):
        run = make_run(http)
        run.record_llm_call("anthropic", "claude-sonnet-4-5-20250929", time.time(), time.perf_counter(),
                            tokens_in=10, tokens_out=5, stop_reason="end_turn",
                            tools_available_count=3, tool_calls_requested_count=1)
        run.end()
        req, res = http.of(EventType.LLM_REQUEST)[0], http.of(EventType.LLM_RESPONSE)[0]
        assert req["span_id"] == res["span_id"]
        assert req["provider"] == "anthropic" and req["tools_available_count"] == 3
        assert res["tokens_total"] == 15 and res["stop_reason"] == "stop"
        assert res["status"] == "success"
        schema_validator(http.events)

    def test_failure_records_error_response_and_error_event(self, http, canaries):
        class RateLimitError(Exception):
            status_code = 429
        run = make_run(http)
        run.record_llm_call("openai", "gpt-4o", time.time(), time.perf_counter(),
                            error=RateLimitError(canaries["prompt"]))
        run.end()
        res = http.of(EventType.LLM_RESPONSE)[0]
        assert res["status"] == "error" and res["error_category"] == "rate_limit" and res["error_code"] == "429"
        assert len(http.of(EventType.ERROR)) == 1
        assert canaries["prompt"] not in http.raw

    def test_a_failed_call_makes_the_run_error_category(self, http):
        run = make_run(http)
        run.record_llm_call("openai", "gpt-4o", time.time(), time.perf_counter(), error=TimeoutError("x"))
        run.end(status="error")
        assert http.of(EventType.AGENT_END)[0]["error_category"] == "timeout"

    def test_request_timestamp_is_the_start_time(self, http):
        run = make_run(http)
        started = time.time() - 5
        run.record_llm_call("openai", "gpt-4o", started, time.perf_counter() - 5)
        run.end()
        assert http.of(EventType.LLM_REQUEST)[0]["timestamp"] < http.of(EventType.LLM_RESPONSE)[0]["timestamp"]

    def test_bad_model_name_is_replaced_and_unknown_provider_is_other(self, http, canaries):
        run = make_run(http)
        run.record_llm_call(canaries["label"], canaries["label"], time.time(), time.perf_counter())
        run.end()
        req = http.of(EventType.LLM_REQUEST)[0]
        assert req["model"] == "unknown" and req["provider"] == "other"

    def test_never_raises_on_garbage(self, http):
        run = make_run(http)
        run.record_llm_call(object(), object(), "not-a-time", "nope", tokens_in=object())
        run.end()


class TestRetry:

    def test_retry_event(self, http, schema_validator):
        run = make_run(http)
        run.retry(attempt=2, error=TimeoutError("x"), delay_ms=250)
        run.end()
        retry = http.of(EventType.RETRY)[0]
        assert retry == {**retry, "attempt": 2, "reason_category": "timeout", "delay_ms": 250}
        schema_validator(http.events)


class TestRemovedFeatures:
    """Old code must keep running, but must not be able to send content."""

    def test_log_does_nothing(self, http, canaries):
        run = make_run(http)
        assert run.log(canaries["prompt"], {"k": canaries["response"]}) is False
        run.end()
        assert http.types() == [EventType.AGENT_START, EventType.AGENT_END]
        assert canaries["prompt"] not in http.raw

    def test_error_message_is_ignored(self, http, canaries):
        run = make_run(http)
        run.end(status="error", error_message=canaries["exception"])
        assert canaries["exception"] not in http.raw
