using System.Globalization;
using System.Security.Cryptography;
using System.Text.RegularExpressions;

namespace Kivviq;

/// <summary>The eight event types of telemetry schema v1. There is no other kind of event.</summary>
public static class EventTypes
{
    public const string AgentStart = "AGENT_START";
    public const string AgentEnd = "AGENT_END";
    public const string LlmRequest = "LLM_REQUEST";
    public const string LlmResponse = "LLM_RESPONSE";
    public const string ToolStart = "TOOL_START";
    public const string ToolEnd = "TOOL_END";
    public const string Error = "ERROR";
    public const string Retry = "RETRY";
}

/// <summary>An event could not be built. The event is dropped; host code is never affected.</summary>
internal sealed class TelemetryException : Exception
{
    public TelemetryException(string message) : base(message) { }
}

internal delegate object Check(object? value);

/// <summary>
/// Typed events. Each type has a fixed list of fields; any other field is refused.
/// There is no field that can carry a prompt, a response, a tool argument or a
/// tool result. Mirrors sdk/kivviq/event.py and schemas/telemetry-v1.schema.json.
/// </summary>
internal static class Events
{
    private static readonly Regex Id32 = new(@"^[0-9a-f]{32}\z", RegexOptions.CultureInvariant);
    private static readonly Regex Id16 = new(@"^[0-9a-f]{16}\z", RegexOptions.CultureInvariant);

    // ── Field validators: each returns the clean value or throws TelemetryException ──
    // (declared before the spec table, which uses them during static initialisation)

    private static object LabelCheck(object? v) =>
        v is string s && Sanitizer.IsSafeLabel(s) ? s : throw new TelemetryException("not a plain label");

    private static object EnvCheck(object? v) =>
        v is string s && Sanitizer.IsSafeLabel(s, Sanitizer.EnvRe) ? s : throw new TelemetryException("not a plain environment label");

    private static object CodeCheck(object? v) =>
        v is string s && Sanitizer.CodeRe.IsMatch(s) && !Sanitizer.LooksPrivate(s) ? s : throw new TelemetryException("not a safe code");

    private static object ClassCheck(object? v) =>
        v is string s && Sanitizer.ClassRe.IsMatch(s) && !Sanitizer.LooksPrivate(s) ? s : throw new TelemetryException("not a class name");

    private static object BoolCheck(object? v) =>
        v is bool b ? b : throw new TelemetryException("not a boolean");

    private static Check OneOf(IReadOnlyCollection<string> allowed)
    {
        return v => v is string s && allowed.Contains(s) ? s : throw new TelemetryException("value not in the allowed list");
    }

    private static Check IntRange(long lo, long hi)
    {
        return v =>
        {
            var n = Sanitizer.SafeInt(v, hi, lo);
            if (!n.HasValue) throw new TelemetryException("not an integer in range");
            return n.Value;
        };
    }

    private static readonly Check StatusCheck = OneOf(new[] { "success", "error" });
    private static readonly Check AgentStatusCheck = OneOf(new[] { "success", "error", "cancelled" });
    private static readonly Check CategoryCheck = OneOf(Sanitizer.Categories);
    private static readonly Check ProviderCheck = OneOf(Sanitizer.Providers);
    private static readonly Check StopCheck = OneOf(Sanitizer.StopReasons);
    private static readonly Check OperationCheck = OneOf(new[] { "chat", "completion", "embedding" });
    private static readonly Check DurationCheck = IntRange(0, 86_400_000);

    private sealed class Spec
    {
        public Spec(Dictionary<string, Check> required, Dictionary<string, Check> optional)
        {
            Required = required;
            Optional = optional;
        }

        public Dictionary<string, Check> Required { get; }
        public Dictionary<string, Check> Optional { get; }
    }

    private static readonly Dictionary<string, Spec> Specs = new(StringComparer.Ordinal)
    {
        [EventTypes.AgentStart] = new Spec(
            new Dictionary<string, Check> { ["agent_name"] = LabelCheck },
            new Dictionary<string, Check> { ["environment"] = EnvCheck }),
        [EventTypes.AgentEnd] = new Spec(
            new Dictionary<string, Check> { ["status"] = AgentStatusCheck, ["duration_ms"] = DurationCheck },
            new Dictionary<string, Check> { ["error_category"] = CategoryCheck }),
        [EventTypes.LlmRequest] = new Spec(
            new Dictionary<string, Check> { ["provider"] = ProviderCheck, ["model"] = LabelCheck, ["operation"] = OperationCheck },
            new Dictionary<string, Check> { ["tools_available_count"] = IntRange(0, 10_000) }),
        [EventTypes.LlmResponse] = new Spec(
            new Dictionary<string, Check> { ["status"] = StatusCheck, ["duration_ms"] = DurationCheck },
            new Dictionary<string, Check>
            {
                ["tokens_in"] = IntRange(0, 1_000_000_000),
                ["tokens_out"] = IntRange(0, 1_000_000_000),
                ["tokens_total"] = IntRange(0, 2_000_000_000),
                ["stop_reason"] = StopCheck,
                ["tool_calls_requested_count"] = IntRange(0, 10_000),
                ["error_category"] = CategoryCheck,
                ["error_code"] = CodeCheck,
            }),
        [EventTypes.ToolStart] = new Spec(
            new Dictionary<string, Check> { ["tool_name"] = LabelCheck },
            new Dictionary<string, Check>()),
        [EventTypes.ToolEnd] = new Spec(
            new Dictionary<string, Check> { ["tool_name"] = LabelCheck, ["status"] = StatusCheck, ["duration_ms"] = DurationCheck },
            new Dictionary<string, Check> { ["error_category"] = CategoryCheck, ["error_code"] = CodeCheck }),
        [EventTypes.Error] = new Spec(
            new Dictionary<string, Check> { ["category"] = CategoryCheck },
            new Dictionary<string, Check> { ["code"] = CodeCheck, ["exception_class"] = ClassCheck, ["retryable"] = BoolCheck }),
        [EventTypes.Retry] = new Spec(
            new Dictionary<string, Check> { ["attempt"] = IntRange(1, 1000), ["reason_category"] = CategoryCheck },
            new Dictionary<string, Check> { ["delay_ms"] = IntRange(0, 3_600_000) }),
    };

    /// <summary>The event types and, for each, the field names the SDK allows (used by tests).</summary>
    internal static IEnumerable<string> AllowedFields(string eventType)
    {
        if (!Specs.TryGetValue(eventType, out var spec)) return Array.Empty<string>();
        return spec.Required.Keys.Concat(spec.Optional.Keys);
    }

    internal static IEnumerable<string> RequiredFields(string eventType) =>
        Specs.TryGetValue(eventType, out var spec) ? spec.Required.Keys : Enumerable.Empty<string>();

    internal static IEnumerable<string> AllTypes => Specs.Keys;

    public static string NewId() => RandomHex(16);

    public static string NewSpanId() => RandomHex(8);

    private static string RandomHex(int bytes)
    {
        var buffer = new byte[bytes];
        RandomNumberGenerator.Fill(buffer);
        return Convert.ToHexString(buffer).ToLowerInvariant();
    }

    public static string UtcIso(DateTimeOffset? at = null)
    {
        var moment = (at ?? DateTimeOffset.UtcNow).ToUniversalTime();
        return moment.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture);
    }

    /// <summary>
    /// Build one event, or throw TelemetryException. Unknown fields and invalid
    /// required fields throw. An invalid optional field is dropped, so one odd
    /// value does not cost the whole event.
    /// </summary>
    public static Dictionary<string, object> Build(
        string eventType,
        string runId,
        string traceId,
        string spanId,
        string? parentSpanId,
        string? timestamp,
        IReadOnlyDictionary<string, object?> fields)
    {
        if (!Specs.TryGetValue(eventType ?? "", out var spec))
        {
            throw new TelemetryException("unknown event type");
        }

        if (runId is null || !Id32.IsMatch(runId)) throw new TelemetryException("bad identifier: run_id");
        if (traceId is null || !Id32.IsMatch(traceId)) throw new TelemetryException("bad identifier: trace_id");
        if (spanId is null || !Id16.IsMatch(spanId)) throw new TelemetryException("bad identifier: span_id");
        if (parentSpanId is not null && !Id16.IsMatch(parentSpanId)) throw new TelemetryException("bad identifier: parent_span_id");

        var evt = new Dictionary<string, object>
        {
            ["schema_version"] = Config.SchemaVersion,
            ["event_id"] = NewId(),
            ["run_id"] = runId,
            ["trace_id"] = traceId,
            ["span_id"] = spanId,
        };
        if (!string.IsNullOrEmpty(parentSpanId)) evt["parent_span_id"] = parentSpanId!;
        evt["type"] = eventType!;
        evt["timestamp"] = timestamp ?? UtcIso();
        evt["sdk_name"] = Config.SdkName;
        evt["sdk_version"] = Config.SdkVersion;

        foreach (var name in fields.Keys)
        {
            if (!spec.Required.ContainsKey(name) && !spec.Optional.ContainsKey(name))
            {
                // Field names are code, not data, so naming them is safe.
                throw new TelemetryException("field not allowed for " + eventType + ": " + name);
            }
        }

        foreach (var pair in spec.Required)
        {
            if (!fields.TryGetValue(pair.Key, out var value) || value is null)
            {
                throw new TelemetryException("missing required field: " + pair.Key);
            }
            evt[pair.Key] = pair.Value(value);
        }

        foreach (var pair in spec.Optional)
        {
            if (!fields.TryGetValue(pair.Key, out var value) || value is null) continue;
            try
            {
                evt[pair.Key] = pair.Value(value);
            }
            catch (TelemetryException)
            {
                // drop the odd optional value
            }
        }

        return evt;
    }
}
