using System.Text.Json;
using Xunit;

namespace Kivviq.Tests;

public class EventTests
{
    private static readonly string RunId = new('a', 32);
    private static readonly string TraceId = new('b', 32);
    private static readonly string SpanId = new('c', 16);
    private static readonly string ParentId = new('d', 16);

    /// <summary>One valid example of every event type.</summary>
    private static Dictionary<string, Dictionary<string, object?>> Examples() => new()
    {
        [EventTypes.AgentStart] = new() { ["agent_name"] = "support-agent", ["environment"] = "production" },
        [EventTypes.AgentEnd] = new() { ["status"] = "success", ["duration_ms"] = 1200, ["error_category"] = null },
        [EventTypes.LlmRequest] = new() { ["provider"] = "openai", ["model"] = "gpt-4o-mini", ["operation"] = "chat", ["tools_available_count"] = 2 },
        [EventTypes.LlmResponse] = new()
        {
            ["status"] = "success", ["duration_ms"] = 800, ["tokens_in"] = 10, ["tokens_out"] = 20,
            ["tokens_total"] = 30, ["stop_reason"] = "stop", ["tool_calls_requested_count"] = 0,
        },
        [EventTypes.ToolStart] = new() { ["tool_name"] = "web_search" },
        [EventTypes.ToolEnd] = new()
        {
            ["tool_name"] = "web_search", ["status"] = "error", ["duration_ms"] = 50,
            ["error_category"] = "timeout", ["error_code"] = "504",
        },
        [EventTypes.Error] = new() { ["category"] = "rate_limit", ["code"] = "429", ["exception_class"] = "RateLimitError", ["retryable"] = true },
        [EventTypes.Retry] = new() { ["attempt"] = 2, ["reason_category"] = "rate_limit", ["delay_ms"] = 500 },
    };

    private static Dictionary<string, object> Build(string type, Dictionary<string, object?> fields, string? parent = null) =>
        Events.Build(type, RunId, TraceId, SpanId, parent, null, fields);

    private static JsonElement Parse(Dictionary<string, object> evt) => JsonDocument.Parse(Json.Serialize(evt)).RootElement.Clone();

    [Fact]
    public void Every_event_type_has_an_example()
    {
        Assert.Equal(Events.AllTypes.OrderBy(t => t), Examples().Keys.OrderBy(t => t));
        Assert.Equal(8, Events.AllTypes.Count());
    }

    [Fact]
    public void Valid_events_match_the_contract()
    {
        foreach (var pair in Examples())
        {
            var evt = Build(pair.Key, pair.Value, ParentId);
            var json = Parse(evt);
            Schema.AssertValid(new[] { json });
            Assert.Equal(pair.Key, json.Str("type"));
            Assert.Equal("dotnet", json.Str("sdk_name"));
            Assert.Equal("0.3.0", json.Str("sdk_version"));
            Assert.EndsWith("Z", json.Str("timestamp"));
            Assert.Equal(ParentId, json.Str("parent_span_id"));
        }
    }

    [Fact]
    public void Event_ids_are_unique_and_identifiers_have_the_right_shape()
    {
        var ids = new HashSet<string>();
        for (var i = 0; i < 50; i++)
        {
            ids.Add((string)Build(EventTypes.ToolStart, new() { ["tool_name"] = "x" })["event_id"]);
        }
        Assert.Equal(50, ids.Count);
        Assert.Equal(32, Events.NewId().Length);
        Assert.Equal(16, Events.NewSpanId().Length);
        Assert.Matches("^[0-9a-f]{32}$", Events.NewId());
        Assert.Matches("^[0-9a-f]{16}$", Events.NewSpanId());
    }

    [Fact]
    public void Timestamps_are_utc_iso_with_milliseconds()
    {
        Assert.Equal("2026-12-08T10:00:00.123Z", Events.UtcIso(new DateTimeOffset(2026, 12, 8, 10, 0, 0, 123, TimeSpan.Zero)));
        Assert.Equal("2026-12-08T10:00:00.000Z", Events.UtcIso(new DateTimeOffset(2026, 12, 8, 12, 0, 0, TimeSpan.FromHours(2))));
        Assert.Matches(@"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$", Events.UtcIso());
    }

    [Theory]
    [InlineData("prompt")]
    [InlineData("messages")]
    [InlineData("system_prompt")]
    [InlineData("response")]
    [InlineData("content")]
    [InlineData("arguments")]
    [InlineData("input")]
    [InlineData("output")]
    [InlineData("message")]
    [InlineData("error_message")]
    [InlineData("metadata")]
    [InlineData("payload")]
    [InlineData("text")]
    [InlineData("result")]
    public void Content_fields_do_not_exist(string field)
    {
        Assert.Throws<TelemetryException>(() => Build(EventTypes.LlmResponse,
            new() { ["status"] = "success", ["duration_ms"] = 1, [field] = Canaries.Response }));
    }

    [Theory]
    [InlineData("USER_INPUT")]
    [InlineData("OUTPUT")]
    [InlineData("LLM_CALL")]
    [InlineData("TOOL_CALL")]
    [InlineData("LOG")]
    public void The_old_content_event_types_are_gone(string old)
    {
        Assert.Throws<TelemetryException>(() => Build(old, new() { ["message"] = "hi" }));
        Assert.DoesNotContain(old, typeof(EventTypes).GetFields().Select(f => (string?)f.GetRawConstantValue()));
    }

    [Fact]
    public void A_missing_required_field_is_refused()
    {
        Assert.Throws<TelemetryException>(() => Build(EventTypes.ToolStart, new()));
        Assert.Throws<TelemetryException>(() => Build(EventTypes.ToolStart, new() { ["tool_name"] = null }));
    }

    [Fact]
    public void A_required_label_must_be_plain()
    {
        Assert.Throws<TelemetryException>(() => Build(EventTypes.ToolStart, new() { ["tool_name"] = Canaries.Label }));
        Assert.Throws<TelemetryException>(() => Build(EventTypes.AgentStart, new() { ["agent_name"] = Canaries.Email }));
    }

    [Fact]
    public void A_bad_enum_is_refused()
    {
        Assert.Throws<TelemetryException>(() => Build(EventTypes.ToolEnd,
            new() { ["tool_name"] = "x", ["status"] = "maybe", ["duration_ms"] = 1 }));
    }

    [Fact]
    public void Wrongly_typed_numbers_are_refused()
    {
        Assert.Throws<TelemetryException>(() => Build(EventTypes.AgentEnd, new() { ["status"] = "success", ["duration_ms"] = "12" }));
        Assert.Throws<TelemetryException>(() => Build(EventTypes.AgentEnd, new() { ["status"] = "success", ["duration_ms"] = true }));
        Assert.Throws<TelemetryException>(() => Build(EventTypes.AgentEnd, new() { ["status"] = "success", ["duration_ms"] = -1 }));
        Assert.Throws<TelemetryException>(() => Build(EventTypes.Retry, new() { ["attempt"] = 0, ["reason_category"] = "timeout" }));
    }

    [Fact]
    public void Bad_identifiers_are_refused()
    {
        var fields = new Dictionary<string, object?> { ["tool_name"] = "x" };
        Assert.Throws<TelemetryException>(() => Events.Build(EventTypes.ToolStart, "nope", TraceId, SpanId, null, null, fields));
        Assert.Throws<TelemetryException>(() => Events.Build(EventTypes.ToolStart, RunId, TraceId, SpanId, "short", null, fields));
        Assert.Throws<TelemetryException>(() => Events.Build(EventTypes.ToolStart, RunId, TraceId, "ABCDEF0123456789", null, null, fields));
    }

    [Fact]
    public void An_invalid_optional_field_is_dropped_not_fatal()
    {
        var evt = Build(EventTypes.LlmResponse, new()
        {
            ["status"] = "success", ["duration_ms"] = 1, ["tokens_in"] = -5, ["tokens_out"] = "lots",
            ["error_code"] = Canaries.Email, ["stop_reason"] = "whatever",
        });
        Assert.False(evt.ContainsKey("tokens_in"));
        Assert.False(evt.ContainsKey("tokens_out"));
        Assert.False(evt.ContainsKey("error_code"));
        Assert.False(evt.ContainsKey("stop_reason"));
    }

    [Fact]
    public void Null_optionals_are_omitted()
    {
        var evt = Build(EventTypes.AgentStart, new() { ["agent_name"] = "a", ["environment"] = null });
        Assert.False(evt.ContainsKey("environment"));
        Assert.False(evt.ContainsKey("parent_span_id"));
    }

    [Fact]
    public void The_json_writer_escapes_and_stays_ascii()
    {
        var text = Json.Serialize(new Dictionary<string, object> { ["k\"x"] = "a\\b\n\u00e9\ud83d\ude00", ["n"] = 5L, ["b"] = false });
        Assert.Equal("{\"k\\\"x\":\"a\\\\b\\u000a\\u00e9\\ud83d\\ude00\",\"n\":5,\"b\":false}", text);
        Assert.All(text, c => Assert.True(c < 0x80));
    }
}

public class ContractTests
{
    private static readonly string[] Common =
    {
        "schema_version", "event_id", "run_id", "trace_id", "span_id", "parent_span_id",
        "type", "timestamp", "sdk_name", "sdk_version",
    };

    [Fact]
    public void The_event_types_are_the_approved_set()
    {
        var names = Schema.Defs.EnumerateObject().Select(p => p.Name).OrderBy(n => n).ToList();
        Assert.Equal(Events.AllTypes.OrderBy(n => n).ToList(), names);
    }

    [Fact]
    public void The_sdk_allows_exactly_the_fields_the_contract_allows()
    {
        foreach (var type in Events.AllTypes)
        {
            var def = Schema.Defs.GetProperty(type);
            var contractFields = def.GetProperty("properties").EnumerateObject().Select(p => p.Name).OrderBy(n => n).ToList();
            var sdkFields = Common.Concat(Events.AllowedFields(type)).OrderBy(n => n).ToList();
            Assert.Equal(contractFields, sdkFields);

            var contractRequired = def.GetProperty("required").EnumerateArray().Select(e => e.GetString()!).ToHashSet();
            Assert.True(Events.RequiredFields(type).All(contractRequired.Contains), type + ": SDK requires a field the contract does not");
        }
    }

    [Fact]
    public void The_batch_is_capped_at_100_events_and_sdk_name_dotnet_is_allowed()
    {
        Assert.Equal(100, Schema.Root.GetProperty("properties").GetProperty("events").GetProperty("maxItems").GetInt32());
        Assert.Equal(Config.MaxBatchEvents, 100);
        var names = Schema.Defs.GetProperty("AGENT_START").GetProperty("properties").GetProperty("sdk_name").GetProperty("enum")
            .EnumerateArray().Select(e => e.GetString()).ToList();
        Assert.Contains("dotnet", names);
    }
}
