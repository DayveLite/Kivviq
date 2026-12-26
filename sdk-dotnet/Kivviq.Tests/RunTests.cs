using System.Text.Json;
using Xunit;

namespace Kivviq.Tests;

public class RunLifecycleTests
{
    [Fact]
    public void Nothing_is_sent_until_the_run_ends()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        client.StartRun("support-agent");
        Assert.Empty(wire.Requests);
    }

    [Fact]
    public void End_sends_one_batch_to_the_telemetry_endpoint()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("support-agent");

        Assert.True(run.End(RunStatus.Success));

        var request = Assert.Single(wire.Requests);
        Assert.Equal("POST", request.Method);
        Assert.Equal("/api/v1/telemetry/batch", request.Path);
        Assert.Equal("Bearer " + Fx.Key, request.Auth);
        Assert.StartsWith("application/json", request.ContentType);
        Assert.StartsWith("{\"schema_version\":1,\"events\":[", request.Text);
        Assert.Equal(new[] { EventTypes.AgentStart, EventTypes.AgentEnd }, wire.Types());
        Schema.AssertValid(wire.Events());
    }

    [Fact]
    public void Events_share_run_and_trace_ids_and_have_unique_event_ids()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        run.Tool("t", () => { });
        run.End();

        var events = wire.Events();
        Assert.All(events, e => Assert.Equal(run.RunId, e.Str("run_id")));
        Assert.All(events, e => Assert.Equal(run.TraceId, e.Str("trace_id")));
        Assert.Equal(events.Count, events.Select(e => e.Str("event_id")).Distinct().Count());
    }

    [Fact]
    public void Agent_start_carries_name_and_environment()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire, environment: "staging");
        client.StartRun("billing-bot").End();
        var start = Assert.Single(wire.Of(EventTypes.AgentStart));
        Assert.Equal("billing-bot", start.Str("agent_name"));
        Assert.Equal("staging", start.Str("environment"));
    }

    [Fact]
    public void A_bad_environment_is_left_out()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire, environment: Canaries.Label);
        client.StartRun("a").End();
        Assert.False(Assert.Single(wire.Of(EventTypes.AgentStart)).Has("environment"));
        Assert.DoesNotContain(Canaries.Label, wire.Raw);
    }

    [Fact]
    public void Agent_end_has_status_and_duration()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        Thread.Sleep(40);
        run.End(RunStatus.Success);
        var end = Assert.Single(wire.Of(EventTypes.AgentEnd));
        Assert.Equal("success", end.Str("status"));
        Assert.True(end.GetProperty("duration_ms").GetInt64() >= 20);
        Assert.False(end.Has("error_category"));
    }

    [Fact]
    public void An_error_end_records_category_class_and_an_error_event()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        run.End(RunStatus.Error, new RateLimitError(Canaries.Exception));

        var error = Assert.Single(wire.Of(EventTypes.Error));
        Assert.Equal("rate_limit", error.Str("category"));
        Assert.Equal("RateLimitError", error.Str("exception_class"));
        Assert.Equal("429", error.Str("code"));
        Assert.True(error.GetProperty("retryable").GetBoolean());
        Assert.Equal("rate_limit", Assert.Single(wire.Of(EventTypes.AgentEnd)).Str("error_category"));
        Assert.DoesNotContain(Canaries.Exception, wire.Raw);
        Schema.AssertValid(wire.Events());
    }

    [Fact]
    public void An_error_end_without_an_exception_has_category_unknown()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        client.StartRun("a").End(RunStatus.Error);
        Assert.Equal("unknown", Assert.Single(wire.Of(EventTypes.AgentEnd)).Str("error_category"));
        Assert.Empty(wire.Of(EventTypes.Error));
    }

    [Fact]
    public void A_success_end_ignores_an_exception()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        client.StartRun("a").End(RunStatus.Success, new InvalidOperationException(Canaries.Exception));
        Assert.Empty(wire.Of(EventTypes.Error));
        Assert.False(Assert.Single(wire.Of(EventTypes.AgentEnd)).Has("error_category"));
    }

    [Fact]
    public void Cancelled_status()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        client.StartRun("a").End(RunStatus.Cancelled);
        Assert.Equal("cancelled", Assert.Single(wire.Of(EventTypes.AgentEnd)).Str("status"));
    }

    [Fact]
    public void An_unknown_status_becomes_error()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        client.StartRun("a").End("banana");
        Assert.Equal("error", Assert.Single(wire.Of(EventTypes.AgentEnd)).Str("status"));
    }

    [Fact]
    public void Ending_twice_does_nothing_the_second_time()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        Assert.True(run.End());
        Assert.False(run.End());
        Assert.Single(wire.Of(EventTypes.AgentEnd));
        Assert.Single(wire.Requests);
    }

    [Fact]
    public void Events_recorded_after_the_end_are_dropped()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        run.End();
        Assert.False(run.Retry(1));
        run.Tool("late", () => { });
        Assert.False(run.RecordLlmCall(new LlmCall { Provider = "openai", Model = "gpt-4o" }));
        run.Flush();
        Assert.Equal(2, wire.Events().Count);
    }

    [Fact]
    public void Ending_twice_from_many_threads_ends_once()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        Parallel.For(0, 16, _ => run.End());
        Assert.Single(wire.Of(EventTypes.AgentEnd));
    }

    [Fact]
    public void A_bad_agent_name_is_replaced()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        client.StartRun(Canaries.Label).End();
        Assert.Equal("unknown", Assert.Single(wire.Of(EventTypes.AgentStart)).Str("agent_name"));
        Assert.DoesNotContain(Canaries.Label, wire.Raw);
    }

    [Fact]
    public void A_null_agent_name_is_replaced()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        client.StartRun(null!).End();
        Assert.Equal("unknown", Assert.Single(wire.Of(EventTypes.AgentStart)).Str("agent_name"));
    }

    [Fact]
    public void Dispose_closes_an_unfinished_run_as_cancelled_and_does_not_end_twice()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        using (client.StartRun("a")) { }
        Assert.Equal("cancelled", Assert.Single(wire.Of(EventTypes.AgentEnd)).Str("status"));

        var wire2 = new Wire();
        using var client2 = Fx.Client(wire2);
        using (var run = client2.StartRun("b")) { run.End(); }
        Assert.Equal("success", Assert.Single(wire2.Of(EventTypes.AgentEnd)).Str("status"));
    }

    [Fact]
    public async Task EndAsync_sends_the_same_batch()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        Assert.True(await run.EndAsync(RunStatus.Success));
        Assert.Equal(new[] { EventTypes.AgentStart, EventTypes.AgentEnd }, wire.Types());
    }
}

public class BatchingTests
{
    [Fact]
    public void The_buffer_is_sent_when_it_reaches_50_events()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        for (var i = 0; i < Config.FlushAtEvents - 2; i++) run.Retry(1);
        Assert.Empty(wire.Requests);          // AGENT_START + 48 retries = 49 events
        run.Retry(1);                          // the 50th event
        Assert.Single(wire.Requests);
        Assert.Equal(Config.FlushAtEvents, wire.Events().Count);

        run.End();
        Assert.Equal(Config.FlushAtEvents + 1, wire.Events().Count);
    }

    [Fact]
    public void Packing_never_exceeds_100_events_or_64_KB()
    {
        var small = Enumerable.Repeat("{\"a\":1}", 207).ToList();
        var bodies = Run.Pack(small, out var complete);
        Assert.True(complete);
        Assert.Equal(3, bodies.Count);
        var counts = bodies.Select(b => JsonDocument.Parse(b).RootElement.GetProperty("events").GetArrayLength()).ToList();
        Assert.Equal(new[] { 100, 100, 7 }, counts);

        var big = Enumerable.Repeat("{\"a\":\"" + new string('x', 1000) + "\"}", 200).ToList();
        var bigBodies = Run.Pack(big, out var bigComplete);
        Assert.True(bigComplete);
        Assert.All(bigBodies, b => Assert.True(b.Length < 64 * 1024));
        Assert.Equal(200, bigBodies.Sum(b => JsonDocument.Parse(b).RootElement.GetProperty("events").GetArrayLength()));
        Assert.True(bigBodies.Count > 2);
    }

    [Fact]
    public void A_single_oversized_event_is_dropped_and_reported()
    {
        var items = new List<string> { "{\"a\":\"" + new string('x', 70_000) + "\"}", "{\"a\":1}" };
        var bodies = Run.Pack(items, out var complete);
        Assert.False(complete);
        var body = Assert.Single(bodies);
        Assert.Equal(1, JsonDocument.Parse(body).RootElement.GetProperty("events").GetArrayLength());
    }

    [Fact]
    public void Many_events_are_delivered_in_capped_batches()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        for (var i = 0; i < 400; i++) run.Retry(1);
        run.End();

        Assert.Equal(402, wire.Events().Count);
        foreach (var request in wire.Requests)
        {
            Assert.True(request.Bytes.Length < 64 * 1024);
            using var doc = JsonDocument.Parse(request.Bytes);
            Assert.InRange(doc.RootElement.GetProperty("events").GetArrayLength(), 1, 100);
        }
    }

    [Fact]
    public void Concurrent_recording_loses_nothing()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        Parallel.For(0, 8, worker =>
        {
            for (var i = 0; i < 25; i++)
            {
                run.Retry(1);
            }
        });
        run.End();

        var events = wire.Events();
        Assert.Equal(202, events.Count);
        Assert.Equal(202, events.Select(e => e.Str("event_id")).Distinct().Count());
        Schema.AssertValid(wire.Requests.SelectMany(r =>
        {
            using var doc = JsonDocument.Parse(r.Bytes);
            return doc.RootElement.GetProperty("events").EnumerateArray().Select(e => e.Clone()).ToList();
        }));
    }
}

public class ToolTests
{
    [Fact]
    public void A_tool_records_a_span_pair()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        var result = run.Tool("web_search", () => 42);
        run.End();

        Assert.Equal(42, result);
        var start = Assert.Single(wire.Of(EventTypes.ToolStart));
        var end = Assert.Single(wire.Of(EventTypes.ToolEnd));
        Assert.Equal(start.Str("span_id"), end.Str("span_id"));
        Assert.Equal("success", end.Str("status"));
        Assert.Equal("web_search", end.Str("tool_name"));
        Assert.Equal(run.RootSpanId, end.Str("parent_span_id"));
        Schema.AssertValid(wire.Events());
    }

    [Fact]
    public void A_failing_tool_is_recorded_and_the_exception_propagates_unchanged()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        var original = new InvalidOperationException(Canaries.Exception);
        Action body = () => throw original;

        var thrown = Assert.Throws<InvalidOperationException>(() => run.Tool("lookup", body));
        Assert.Same(original, thrown);
        run.End();

        var end = Assert.Single(wire.Of(EventTypes.ToolEnd));
        Assert.Equal("error", end.Str("status"));
        Assert.Equal("tool_error", end.Str("error_category"));
        var error = Assert.Single(wire.Of(EventTypes.Error));
        Assert.Equal("InvalidOperationException", error.Str("exception_class"));
        Assert.Equal(end.Str("span_id"), error.Str("span_id"));
        Assert.DoesNotContain(Canaries.Exception, wire.Raw);
    }

    [Fact]
    public void The_tool_name_must_be_a_plain_label()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        run.Tool(Canaries.Label, () => { });
        run.Tool(Canaries.Email, () => { });
        run.End();
        Assert.All(wire.Of(EventTypes.ToolEnd), e => Assert.Equal("unknown", e.Str("tool_name")));
        Assert.All(wire.Of(EventTypes.ToolStart), e => Assert.Equal("unknown", e.Str("tool_name")));
    }

    [Fact]
    public void An_llm_call_inside_a_tool_is_its_child_and_tools_nest()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        run.Tool("outer", () =>
        {
            run.RecordLlmCall(new LlmCall { Provider = "openai", Model = "gpt-4o" });
            run.Tool("inner", () => { });
        });
        run.RecordLlmCall(new LlmCall { Provider = "openai", Model = "gpt-4o" });
        run.End();

        var tools = wire.Of(EventTypes.ToolStart).ToDictionary(e => e.Str("tool_name"), e => e);
        var llm = wire.Of(EventTypes.LlmRequest);
        Assert.Equal(tools["outer"].Str("span_id"), llm[0].Str("parent_span_id"));
        Assert.Equal(run.RootSpanId, llm[1].Str("parent_span_id"));
        Assert.Equal(tools["outer"].Str("span_id"), tools["inner"].Str("parent_span_id"));
        Assert.Equal(run.RootSpanId, tools["outer"].Str("parent_span_id"));
    }

    [Fact]
    public async Task Async_tools_keep_their_children_across_awaits_and_restore_the_parent()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");

        await run.ToolAsync("slow", async () =>
        {
            await Task.Delay(10);
            run.RecordLlmCall(new LlmCall { Provider = "openai", Model = "inside" });
        });
        run.RecordLlmCall(new LlmCall { Provider = "openai", Model = "outside" });
        var value = await run.ToolAsync("value", async () =>
        {
            await Task.Yield();
            return 7;
        });
        run.End();

        Assert.Equal(7, value);
        var slow = wire.Of(EventTypes.ToolStart).Single(e => e.Str("tool_name") == "slow");
        var inside = wire.Of(EventTypes.LlmRequest).Single(e => e.Str("model") == "inside");
        var outside = wire.Of(EventTypes.LlmRequest).Single(e => e.Str("model") == "outside");
        Assert.Equal(slow.Str("span_id"), inside.Str("parent_span_id"));
        Assert.Equal(run.RootSpanId, outside.Str("parent_span_id"));
    }

    [Fact]
    public async Task Concurrent_tools_do_not_mix_up_their_children()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");

        Func<string, Task> work = name => run.ToolAsync(name, async () =>
        {
            await Task.Delay(15);
            run.RecordLlmCall(new LlmCall { Provider = "openai", Model = "model-" + name });
        });
        await Task.WhenAll(work("alpha"), work("beta"), work("gamma"));
        run.End();

        foreach (var name in new[] { "alpha", "beta", "gamma" })
        {
            var tool = wire.Of(EventTypes.ToolStart).Single(e => e.Str("tool_name") == name);
            var llm = wire.Of(EventTypes.LlmRequest).Single(e => e.Str("model") == "model-" + name);
            Assert.Equal(tool.Str("span_id"), llm.Str("parent_span_id"));
        }
    }

    [Fact]
    public async Task A_failing_async_tool_propagates_and_is_recorded()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        await Assert.ThrowsAsync<InvalidOperationException>(() => run.ToolAsync("fetch", async () =>
        {
            await Task.Yield();
            throw new InvalidOperationException(Canaries.Exception);
        }));
        run.End();
        Assert.Equal("error", Assert.Single(wire.Of(EventTypes.ToolEnd)).Str("status"));
        Assert.DoesNotContain(Canaries.Exception, wire.Raw);
    }

    [Fact]
    public void A_tool_span_can_be_opened_by_hand()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        using (var span = run.StartTool("manual"))
        {
            span.Fail(new TimeoutException(Canaries.Exception));
        }
        run.End();
        var end = Assert.Single(wire.Of(EventTypes.ToolEnd));
        Assert.Equal("timeout", end.Str("error_category"));
        Assert.DoesNotContain(Canaries.Exception, wire.Raw);
    }

    [Fact]
    public void Disposing_a_tool_span_twice_records_it_once()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        var span = run.StartTool("once");
        span.Dispose();
        span.Dispose();
        run.End();
        Assert.Single(wire.Of(EventTypes.ToolEnd));
    }
}

public class LlmCallTests
{
    [Fact]
    public void A_success_records_a_request_and_a_response()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        run.RecordLlmCall(new LlmCall
        {
            Provider = "anthropic", Model = "claude-sonnet-4-5-20250929", TokensIn = 10, TokensOut = 5,
            StopReason = "end_turn", ToolsAvailableCount = 3, ToolCallsRequestedCount = 1,
            Duration = TimeSpan.FromMilliseconds(250),
        });
        run.End();

        var request = Assert.Single(wire.Of(EventTypes.LlmRequest));
        var response = Assert.Single(wire.Of(EventTypes.LlmResponse));
        Assert.Equal(request.Str("span_id"), response.Str("span_id"));
        Assert.Equal("anthropic", request.Str("provider"));
        Assert.Equal("chat", request.Str("operation"));
        Assert.Equal(3, request.GetProperty("tools_available_count").GetInt32());
        Assert.Equal(15, response.GetProperty("tokens_total").GetInt32());
        Assert.Equal("stop", response.Str("stop_reason"));
        Assert.Equal("success", response.Str("status"));
        Assert.Equal(250, response.GetProperty("duration_ms").GetInt64());
        Schema.AssertValid(wire.Events());
    }

    [Fact]
    public void A_failure_records_an_error_response_and_an_error_event()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        run.RecordLlmCall(new LlmCall { Provider = "openai", Model = "gpt-4o", Error = new RateLimitError(Canaries.Prompt) });
        run.End();

        var response = Assert.Single(wire.Of(EventTypes.LlmResponse));
        Assert.Equal("error", response.Str("status"));
        Assert.Equal("rate_limit", response.Str("error_category"));
        Assert.Equal("429", response.Str("error_code"));
        Assert.Single(wire.Of(EventTypes.Error));
        Assert.DoesNotContain(Canaries.Prompt, wire.Raw);
        Schema.AssertValid(wire.Events());
    }

    [Fact]
    public void A_failed_call_becomes_the_runs_error_category()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        run.RecordLlmCall(new LlmCall { Provider = "openai", Model = "gpt-4o", Error = new TimeoutException("x") });
        run.End(RunStatus.Error);
        Assert.Equal("timeout", Assert.Single(wire.Of(EventTypes.AgentEnd)).Str("error_category"));
    }

    [Fact]
    public void The_request_timestamp_is_the_start_time()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        run.RecordLlmCall(new LlmCall
        {
            Provider = "openai", Model = "gpt-4o",
            Started = DateTimeOffset.UtcNow.AddSeconds(-5), Duration = TimeSpan.FromSeconds(5),
        });
        run.End();
        var request = Assert.Single(wire.Of(EventTypes.LlmRequest)).Str("timestamp");
        var response = Assert.Single(wire.Of(EventTypes.LlmResponse)).Str("timestamp");
        Assert.True(string.CompareOrdinal(request, response) < 0);
    }

    [Fact]
    public void A_bad_model_is_unknown_and_an_unknown_provider_is_other()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        run.RecordLlmCall(new LlmCall { Provider = Canaries.Label, Model = Canaries.Label });
        run.End();
        var request = Assert.Single(wire.Of(EventTypes.LlmRequest));
        Assert.Equal("unknown", request.Str("model"));
        Assert.Equal("other", request.Str("provider"));
        Assert.DoesNotContain(Canaries.Label, wire.Raw);
    }

    [Fact]
    public void Odd_numbers_and_operations_are_dropped_or_coerced_not_fatal()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        Assert.True(run.RecordLlmCall(new LlmCall
        {
            Provider = "openai", Model = "gpt-4o", Operation = Canaries.Prompt,
            TokensIn = -5, TokensOut = 3, ToolsAvailableCount = -1, StopReason = Canaries.Response,
        }));
        run.End();
        var request = Assert.Single(wire.Of(EventTypes.LlmRequest));
        var response = Assert.Single(wire.Of(EventTypes.LlmResponse));
        Assert.Equal("chat", request.Str("operation"));
        Assert.False(request.Has("tools_available_count"));
        Assert.False(response.Has("tokens_in"));
        Assert.Equal(3, response.GetProperty("tokens_out").GetInt32());
        Assert.Equal(3, response.GetProperty("tokens_total").GetInt32());
        Assert.Equal("other", response.Str("stop_reason"));
        Assert.DoesNotContain(Canaries.Prompt, wire.Raw);
        Assert.DoesNotContain(Canaries.Response, wire.Raw);
    }

    [Fact]
    public void A_null_call_does_not_throw()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        Assert.False(run.RecordLlmCall(null!));
        run.End();
    }
}

public class RetryTests
{
    [Fact]
    public void A_retry_event()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        Assert.True(run.Retry(2, new TimeoutException(Canaries.Exception), 250));
        run.End();
        var retry = Assert.Single(wire.Of(EventTypes.Retry));
        Assert.Equal(2, retry.GetProperty("attempt").GetInt32());
        Assert.Equal("timeout", retry.Str("reason_category"));
        Assert.Equal(250, retry.GetProperty("delay_ms").GetInt32());
        Assert.DoesNotContain(Canaries.Exception, wire.Raw);
        Schema.AssertValid(wire.Events());
    }

    [Fact]
    public void A_retry_without_an_error_is_unknown_and_an_invalid_attempt_is_dropped()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var run = client.StartRun("a");
        Assert.True(run.Retry(1));
        Assert.False(run.Retry(0));
        run.End();
        Assert.Equal("unknown", Assert.Single(wire.Of(EventTypes.Retry)).Str("reason_category"));
    }
}

public class TraceTests
{
    [Fact]
    public void Trace_runs_the_function_and_ends_the_run()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        Run? inside = null;
        var result = client.Trace("agent", run =>
        {
            inside = run;
            Assert.Same(run, KivviqClient.CurrentRun);
            return 5;
        });
        Assert.Equal(5, result);
        Assert.NotNull(inside);
        Assert.Null(KivviqClient.CurrentRun);
        Assert.Equal("success", Assert.Single(wire.Of(EventTypes.AgentEnd)).Str("status"));
    }

    [Fact]
    public void Trace_records_a_failure_and_rethrows_the_same_exception()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var original = new InvalidOperationException(Canaries.Exception);
        Action<Run> body = _ => throw original;
        var thrown = Assert.Throws<InvalidOperationException>(() => client.Trace("agent", body));
        Assert.Same(original, thrown);
        Assert.Equal("error", Assert.Single(wire.Of(EventTypes.AgentEnd)).Str("status"));
        Assert.Single(wire.Of(EventTypes.Error));
        Assert.DoesNotContain(Canaries.Exception, wire.Raw);
    }

    [Fact]
    public async Task TraceAsync_returns_the_value_and_records_tools()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        var value = await client.TraceAsync("agent", async run =>
        {
            await run.ToolAsync("search", async () => await Task.Delay(1));
            return "done";
        });
        Assert.Equal("done", value);
        Assert.Equal("success", Assert.Single(wire.Of(EventTypes.AgentEnd)).Str("status"));
        Assert.Single(wire.Of(EventTypes.ToolEnd));
        Assert.Null(KivviqClient.CurrentRun);
    }

    [Fact]
    public async Task TraceAsync_records_a_failure_and_rethrows()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        await Assert.ThrowsAsync<InvalidOperationException>(() => client.TraceAsync("agent", async run =>
        {
            await Task.Yield();
            throw new InvalidOperationException(Canaries.Exception);
        }));
        Assert.Equal("error", Assert.Single(wire.Of(EventTypes.AgentEnd)).Str("status"));
        Assert.DoesNotContain(Canaries.Exception, wire.Raw);
    }

    [Fact]
    public async Task A_run_cancelled_by_its_token_is_cancelled_not_an_error()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        using var cts = new CancellationTokenSource();
        cts.Cancel();
        await Assert.ThrowsAsync<OperationCanceledException>(() => client.TraceAsync("agent", run =>
        {
            cts.Token.ThrowIfCancellationRequested();
            return Task.CompletedTask;
        }));
        Assert.Equal("cancelled", Assert.Single(wire.Of(EventTypes.AgentEnd)).Str("status"));
        Assert.Empty(wire.Of(EventTypes.Error));
    }
}
