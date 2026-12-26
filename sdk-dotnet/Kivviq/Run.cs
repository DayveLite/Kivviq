using System.Diagnostics;
using System.Text;

namespace Kivviq;

/// <summary>How a run ended.</summary>
public static class RunStatus
{
    public const string Success = "success";
    public const string Error = "error";
    public const string Cancelled = "cancelled";
}

/// <summary>
/// Facts about one model call. Counts, names and an error object: there is no
/// place for a prompt or a response. The error is reduced to a category, a class
/// name and a status code; its message is never read.
/// </summary>
public sealed class LlmCall
{
    /// <summary>One of openai, anthropic, gemini, mistral, ollama, bedrock, azure_openai, deepseek, groq, together, fireworks, openrouter, xai, perplexity. Anything else is recorded as "other".</summary>
    public string Provider { get; set; } = "other";

    /// <summary>A plain label such as "gpt-4o". Anything else is recorded as "unknown".</summary>
    public string Model { get; set; } = "unknown";

    /// <summary>"chat", "completion" or "embedding". Anything else is recorded as "chat".</summary>
    public string Operation { get; set; } = "chat";

    public int? ToolsAvailableCount { get; set; }
    public long? TokensIn { get; set; }
    public long? TokensOut { get; set; }

    /// <summary>The provider's stop reason; mapped onto stop, length, tool_use, content_filter, error or other.</summary>
    public string? StopReason { get; set; }

    public int? ToolCallsRequestedCount { get; set; }

    /// <summary>When the call started. Default: now minus Duration.</summary>
    public DateTimeOffset? Started { get; set; }

    /// <summary>How long the call took. Default: zero.</summary>
    public TimeSpan? Duration { get; set; }

    /// <summary>Set when the call failed.</summary>
    public Exception? Error { get; set; }
}

/// <summary>The span that new LLM calls and tool calls hang under (flows with async calls).</summary>
internal sealed class SpanScope
{
    public SpanScope(Run owner, string spanId)
    {
        Owner = owner;
        SpanId = spanId;
    }

    public Run Owner { get; }
    public string SpanId { get; }
}

/// <summary>
/// An open tool span. Dispose records the tool call (TOOL_START and TOOL_END).
/// Call Fail(exception) first if the tool failed; only its category and class
/// name are recorded. What went in and what came out is never seen.
/// </summary>
public sealed class ToolSpan : IDisposable
{
    private readonly Run _run;
    private readonly string _name;
    private readonly string _spanId;
    private readonly string _parentSpanId;
    private readonly SpanScope? _previous;
    private readonly DateTimeOffset _startedAt = DateTimeOffset.UtcNow;
    private readonly long _startTimestamp = Stopwatch.GetTimestamp();
    private Exception? _error;
    private int _done;

    internal ToolSpan(Run run, string name, string spanId, string parentSpanId, SpanScope? previous)
    {
        _run = run;
        _name = name;
        _spanId = spanId;
        _parentSpanId = parentSpanId;
        _previous = previous;
    }

    public void Fail(Exception error)
    {
        _error = error;
    }

    public void Dispose()
    {
        if (Interlocked.Exchange(ref _done, 1) != 0) return;
        try
        {
            Run.CurrentScope.Value = _previous;
            var elapsed = Stopwatch.GetElapsedTime(_startTimestamp);
            _run.RecordTool(_name, _spanId, _parentSpanId, _startedAt, elapsed, _error);
        }
        catch (Exception)
        {
            // telemetry never breaks the host
        }
    }
}

/// <summary>
/// One execution of an agent. Collects typed, metadata-only events in memory and
/// sends them in batches when the run ends (or every 50 events). Safe for
/// concurrent use. Every method swallows its own failures.
///
///     using var run = kivviq.StartRun("support-agent");
///     run.Tool("search", () => Search(query));
///     run.End(RunStatus.Success);
/// </summary>
public sealed class Run : IDisposable
{
    internal static readonly AsyncLocal<SpanScope?> CurrentScope = new();

    private readonly Transport _transport;
    private readonly Action<string>? _debug;
    private readonly object _lock = new();
    private readonly List<string> _buffer = new();
    private readonly Stopwatch _clock = Stopwatch.StartNew();
    private bool _ended;
    private string? _firstErrorCategory;

    internal Run(Transport transport, Action<string>? debug, string? agentName, string? environment)
    {
        _transport = transport;
        _debug = debug;
        RunId = Events.NewId();
        TraceId = Events.NewId();
        RootSpanId = Events.NewSpanId();

        Emit(EventTypes.AgentStart, RootSpanId, null, null, new Dictionary<string, object?>
        {
            ["agent_name"] = Label(agentName, "agent name"),
            ["environment"] = Sanitizer.CleanEnvironment(environment),
        });
    }

    public string RunId { get; }
    public string TraceId { get; }
    internal string RootSpanId { get; }

    // ── Public API ──

    /// <summary>
    /// Record a tool call. Only the tool's name, how long it took and whether it
    /// failed are recorded. If the body throws, the exception's category and class
    /// name are recorded (never its message) and it is re-thrown unchanged.
    /// </summary>
    public T Tool<T>(string name, Func<T> body)
    {
        using var span = StartTool(name);
        try
        {
            return body();
        }
        catch (Exception e)
        {
            span.Fail(e);
            throw;
        }
    }

    public void Tool(string name, Action body)
    {
        using var span = StartTool(name);
        try
        {
            body();
        }
        catch (Exception e)
        {
            span.Fail(e);
            throw;
        }
    }

    public async Task<T> ToolAsync<T>(string name, Func<Task<T>> body)
    {
        using var span = StartTool(name);
        try
        {
            return await body().ConfigureAwait(false);
        }
        catch (Exception e)
        {
            span.Fail(e);
            throw;
        }
    }

    public async Task ToolAsync(string name, Func<Task> body)
    {
        using var span = StartTool(name);
        try
        {
            await body().ConfigureAwait(false);
        }
        catch (Exception e)
        {
            span.Fail(e);
            throw;
        }
    }

    /// <summary>
    /// Open a tool span by hand. LLM calls and tool calls made while it is open (in
    /// the same async flow) are its children. Dispose it to record the call.
    /// </summary>
    public ToolSpan StartTool(string name)
    {
        var spanId = Events.NewSpanId();
        var parent = CurrentSpanId();
        var previous = CurrentScope.Value;
        CurrentScope.Value = new SpanScope(this, spanId);
        return new ToolSpan(this, name, spanId, parent, previous);
    }

    /// <summary>Record that an operation is being tried again. The error, if given, is reduced to a category.</summary>
    public bool Retry(int attempt, Exception? error = null, int? delayMs = null)
    {
        try
        {
            var category = error is null ? "unknown" : Sanitizer.Categorize(error).Category;
            return Emit(EventTypes.Retry, CurrentSpanId(), null, null, new Dictionary<string, object?>
            {
                ["attempt"] = attempt,
                ["reason_category"] = category,
                ["delay_ms"] = delayMs,
            });
        }
        catch (Exception e)
        {
            Note("could not record a retry: " + e.GetType().Name);
            return false;
        }
    }

    /// <summary>Record one model call as an LLM_REQUEST / LLM_RESPONSE pair. Never throws.</summary>
    public bool RecordLlmCall(LlmCall call)
    {
        try
        {
            if (call is null) return false;

            var span = Events.NewSpanId();
            var parent = CurrentSpanId();
            var duration = call.Duration ?? TimeSpan.Zero;
            if (duration < TimeSpan.Zero) duration = TimeSpan.Zero;
            var started = call.Started ?? DateTimeOffset.UtcNow - duration;
            var durationMs = (long)duration.TotalMilliseconds;

            var tokensIn = Sanitizer.SafeInt(call.TokensIn, 1_000_000_000);
            var tokensOut = Sanitizer.SafeInt(call.TokensOut, 1_000_000_000);
            long? tokensTotal = tokensIn.HasValue || tokensOut.HasValue
                ? (tokensIn ?? 0) + (tokensOut ?? 0)
                : null;

            var operation = call.Operation == "completion" || call.Operation == "embedding" ? call.Operation : "chat";

            var ok = Emit(EventTypes.LlmRequest, span, parent, Events.UtcIso(started), new Dictionary<string, object?>
            {
                ["provider"] = Sanitizer.CleanProvider(call.Provider),
                ["model"] = Label(call.Model, "model name"),
                ["operation"] = operation,
                ["tools_available_count"] = call.ToolsAvailableCount,
            });

            var failed = call.Error is not null;
            var info = failed ? Sanitizer.Categorize(call.Error!, "llm") : default;
            ok &= Emit(EventTypes.LlmResponse, span, parent, null, new Dictionary<string, object?>
            {
                ["status"] = failed ? "error" : "success",
                ["duration_ms"] = durationMs,
                ["tokens_in"] = tokensIn,
                ["tokens_out"] = tokensOut,
                ["tokens_total"] = tokensTotal,
                ["stop_reason"] = Sanitizer.NormalizeStopReason(call.StopReason),
                ["tool_calls_requested_count"] = call.ToolCallsRequestedCount,
                ["error_category"] = failed ? info.Category : null,
                ["error_code"] = failed ? info.Code : null,
            });
            if (failed)
            {
                NoteError(info.Category);
                ok &= Emit(EventTypes.Error, span, parent, null, ErrorFields(info));
            }
            return ok;
        }
        catch (Exception e)
        {
            Note("could not record an LLM call: " + e.GetType().Name);
            return false;
        }
    }

    /// <summary>
    /// End the run and send whatever is still buffered. status is "success", "error"
    /// or "cancelled" (anything else is recorded as "error"). Pass the exception as
    /// error and Kivviq records its category and class name; the message is never read.
    /// Returns true if Kivviq accepted every batch. Ending twice does nothing.
    /// </summary>
    public bool End(string status = RunStatus.Success, Exception? error = null)
    {
        try
        {
            if (!FinishEvents(status, error)) return false;
            return Flush();
        }
        catch (Exception e)
        {
            Note("could not end the run: " + e.GetType().Name);
            return false;
        }
    }

    /// <summary>Like End, but does not block a thread while sending.</summary>
    public async Task<bool> EndAsync(string status = RunStatus.Success, Exception? error = null)
    {
        try
        {
            if (!FinishEvents(status, error)) return false;
            return await FlushAsync().ConfigureAwait(false);
        }
        catch (Exception e)
        {
            Note("could not end the run: " + e.GetType().Name);
            return false;
        }
    }

    /// <summary>Send buffered events now. Returns true if nothing was lost.</summary>
    public bool Flush()
    {
        try
        {
            var bodies = TakeBodies(out var complete);
            foreach (var body in bodies)
            {
                if (!_transport.Post(body)) complete = false;
            }
            return complete;
        }
        catch (Exception e)
        {
            Note("could not send events: " + e.GetType().Name);
            return false;
        }
    }

    public async Task<bool> FlushAsync()
    {
        try
        {
            var bodies = TakeBodies(out var complete);
            foreach (var body in bodies)
            {
                if (!await _transport.PostAsync(body).ConfigureAwait(false)) complete = false;
            }
            return complete;
        }
        catch (Exception e)
        {
            Note("could not send events: " + e.GetType().Name);
            return false;
        }
    }

    /// <summary>A run that was never ended is closed as "cancelled", not reported as a success.</summary>
    public void Dispose()
    {
        bool ended;
        lock (_lock)
        {
            ended = _ended;
        }
        if (!ended) End(RunStatus.Cancelled);
    }

    public override string ToString() => "Run " + RunId;

    // ── Internals ──

    /// <summary>How a traced function's outcome maps to a run status.</summary>
    internal static void Outcome(Exception error, out string status, out Exception? reported)
    {
        if (error is OperationCanceledException cancelled && cancelled.CancellationToken.IsCancellationRequested)
        {
            status = RunStatus.Cancelled;
            reported = null;
        }
        else
        {
            status = RunStatus.Error;
            reported = error;
        }
    }

    internal void RecordTool(string name, string spanId, string parentSpanId, DateTimeOffset startedAt, TimeSpan elapsed, Exception? error)
    {
        try
        {
            var clean = Label(name, "tool name");
            Emit(EventTypes.ToolStart, spanId, parentSpanId, Events.UtcIso(startedAt), new Dictionary<string, object?>
            {
                ["tool_name"] = clean,
            });

            var failed = error is not null;
            var info = failed ? Sanitizer.Categorize(error!, "tool") : default;
            Emit(EventTypes.ToolEnd, spanId, parentSpanId, null, new Dictionary<string, object?>
            {
                ["tool_name"] = clean,
                ["status"] = failed ? "error" : "success",
                ["duration_ms"] = (long)elapsed.TotalMilliseconds,
                ["error_category"] = failed ? info.Category : null,
                ["error_code"] = failed ? info.Code : null,
            });
            if (failed)
            {
                NoteError(info.Category);
                Emit(EventTypes.Error, spanId, parentSpanId, null, ErrorFields(info));
            }
        }
        catch (Exception e)
        {
            Note("could not record a tool call: " + e.GetType().Name);
        }
    }

    private string CurrentSpanId()
    {
        var scope = CurrentScope.Value;
        return scope is not null && ReferenceEquals(scope.Owner, this) ? scope.SpanId : RootSpanId;
    }

    private static Dictionary<string, object?> ErrorFields(ErrorInfo info)
    {
        return new Dictionary<string, object?>
        {
            ["category"] = info.Category,
            ["exception_class"] = info.ExceptionClass,
            ["code"] = info.Code,
            ["retryable"] = info.Retryable,
        };
    }

    private string Label(string? value, string what)
    {
        if (Sanitizer.IsSafeLabel(value)) return value!;
        // Names the kind of value that was replaced, never the value itself.
        Note("a " + what + " was replaced with 'unknown' because it is not a plain label (letters, digits, _ . : / -, up to 64 characters) or it looks like private data. Kivviq never records free text.");
        return "unknown";
    }

    private void NoteError(string category)
    {
        lock (_lock)
        {
            _firstErrorCategory ??= category;
        }
    }

    private void Note(string message)
    {
        try
        {
            _debug?.Invoke(message);
        }
        catch (Exception)
        {
            // a throwing callback must not affect the host
        }
    }

    /// <summary>Marks the run ended and buffers its closing events. False if it had already ended.</summary>
    private bool FinishEvents(string status, Exception? error)
    {
        lock (_lock)
        {
            if (_ended)
            {
                Note("this run has already been ended");
                return false;
            }
            _ended = true;
        }

        if (status != RunStatus.Success && status != RunStatus.Error && status != RunStatus.Cancelled)
        {
            status = RunStatus.Error;
        }

        string? category = null;
        if (error is not null && status != RunStatus.Success)
        {
            var info = Sanitizer.Categorize(error);
            category = info.Category;
            Emit(EventTypes.Error, RootSpanId, null, null, ErrorFields(info), final: true);
        }
        else if (status == RunStatus.Error)
        {
            lock (_lock)
            {
                category = _firstErrorCategory ?? "unknown";
            }
        }

        Emit(EventTypes.AgentEnd, RootSpanId, null, null, new Dictionary<string, object?>
        {
            ["status"] = status,
            ["duration_ms"] = _clock.ElapsedMilliseconds,
            ["error_category"] = category,
        }, final: true);
        return true;
    }

    /// <summary>Build, validate and buffer one event. Never throws.</summary>
    private bool Emit(string type, string spanId, string? parentSpanId, string? timestamp,
        Dictionary<string, object?> fields, bool final = false)
    {
        try
        {
            var evt = Events.Build(type, RunId, TraceId, spanId, parentSpanId, timestamp, fields);
            var json = Json.Serialize(evt);

            bool flushNow;
            lock (_lock)
            {
                if (_ended && !final) return false;
                _buffer.Add(json);
                flushNow = !final && _buffer.Count >= Config.FlushAtEvents;
            }
            if (flushNow) Flush();
            return true;
        }
        catch (TelemetryException e)
        {
            // The message names a field or a rule, never a value.
            Note("dropped a " + type + " event: " + e.Message);
            return false;
        }
        catch (Exception e)
        {
            Note("could not record a " + type + " event: " + e.GetType().Name);
            return false;
        }
    }

    /// <summary>
    /// Take the buffered events and pack them into request bodies: at most 100
    /// events each and under 64 KB. complete is false if an event had to be dropped.
    /// Events are pure ASCII, so characters equal bytes.
    /// </summary>
    private List<string> TakeBodies(out bool complete)
    {
        List<string> pending;
        lock (_lock)
        {
            pending = new List<string>(_buffer);
            _buffer.Clear();
        }
        return Pack(pending, out complete);
    }

    internal static List<string> Pack(IReadOnlyList<string> pending, out bool complete)
    {
        complete = true;
        var bodies = new List<string>();
        var index = 0;
        while (index < pending.Count)
        {
            var sb = new StringBuilder(Config.BodyPrefix, 4096);
            var count = 0;
            while (index < pending.Count && count < Config.MaxBatchEvents)
            {
                var item = pending[index];
                var projected = sb.Length + (count > 0 ? 1 : 0) + item.Length + Config.BodySuffix.Length;
                if (projected >= Config.MaxBodyBytes) break;
                if (count > 0) sb.Append(',');
                sb.Append(item);
                count++;
                index++;
            }
            if (count == 0)
            {
                // a single event larger than the limit; drop it so the queue moves on
                index++;
                complete = false;
                continue;
            }
            sb.Append(Config.BodySuffix);
            bodies.Add(sb.ToString());
        }
        return bodies;
    }
}
