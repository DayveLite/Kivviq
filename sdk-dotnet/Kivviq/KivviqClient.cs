namespace Kivviq;

public sealed class KivviqOptions
{
    /// <summary>Falls back to the KIVVIQ_API_KEY environment variable.</summary>
    public string? ApiKey { get; set; }

    /// <summary>Falls back to KIVVIQ_BACKEND_URL, then the hosted Kivviq backend.</summary>
    public string? BackendUrl { get; set; }

    /// <summary>A plain label such as "production". Falls back to KIVVIQ_ENVIRONMENT. Ignored if it is not a plain label.</summary>
    public string? Environment { get; set; }

    public TimeSpan Timeout { get; set; } = TimeSpan.FromSeconds(5);

    /// <summary>
    /// Receives short notes about telemetry problems. Notes contain only fixed text,
    /// exception type names and HTTP status codes, never recorded or rejected values.
    /// Default: ignore.
    /// </summary>
    public Action<string>? Debug { get; set; }

    /// <summary>For tests: replace the network layer.</summary>
    public HttpMessageHandler? Handler { get; set; }

    /// <summary>Pause before the one retry of a failed batch.</summary>
    internal TimeSpan RetryDelay { get; set; } = TimeSpan.FromMilliseconds(500);
}

/// <summary>
/// Records metadata about what your AI agent does: timings, token counts, model
/// and tool names, statuses and error categories. It never records prompts,
/// responses, tool arguments or results, or exception messages.
/// Telemetry never breaks your program: if the backend is down, your code runs
/// normally.
/// </summary>
public sealed class KivviqClient : IDisposable
{
    private static readonly AsyncLocal<Run?> Current = new();

    private readonly Transport _transport;
    private readonly string? _environment;
    private readonly Action<string>? _debug;

    public KivviqClient(KivviqOptions? options = null)
    {
        options ??= new KivviqOptions();
        var key = options.ApiKey ?? System.Environment.GetEnvironmentVariable("KIVVIQ_API_KEY");
        if (string.IsNullOrWhiteSpace(key))
        {
            throw new ArgumentException("Kivviq: ApiKey is required (or set KIVVIQ_API_KEY)");
        }

        var url = options.BackendUrl ?? System.Environment.GetEnvironmentVariable("KIVVIQ_BACKEND_URL");
        if (string.IsNullOrWhiteSpace(url)) url = Config.DefaultBackendUrl;

        var environment = options.Environment ?? System.Environment.GetEnvironmentVariable("KIVVIQ_ENVIRONMENT");
        _environment = string.IsNullOrWhiteSpace(environment) ? null : environment;
        _debug = options.Debug;
        _transport = new Transport(key.Trim(), url, options.Timeout, options.Handler, options.RetryDelay, options.Debug);
    }

    /// <summary>The run active in the current async flow (set by Trace and TraceAsync), or null.</summary>
    public static Run? CurrentRun => Current.Value;

    /// <summary>
    /// Start a run. Never touches the network and never fails because Kivviq is
    /// unreachable: events are buffered and sent when the run ends.
    /// </summary>
    /// <param name="name">A plain label for the agent, such as "support-agent"
    /// (letters, digits, _ . : / -, up to 64 characters). Anything else is recorded as "unknown".</param>
    public Run StartRun(string name)
    {
        return new Run(_transport, _debug, name, _environment);
    }

    /// <summary>Runs the function as one traced run. Exceptions are recorded (category and class name only) and re-thrown unchanged.</summary>
    public T Trace<T>(string name, Func<Run, T> body)
    {
        var run = StartRun(name);
        var previous = Current.Value;
        Current.Value = run;
        try
        {
            var result = body(run);
            run.End(RunStatus.Success);
            return result;
        }
        catch (Exception e)
        {
            Run.Outcome(e, out var status, out var error);
            run.End(status, error);
            throw;
        }
        finally
        {
            Current.Value = previous;
        }
    }

    public void Trace(string name, Action<Run> body)
    {
        Trace<object?>(name, run =>
        {
            body(run);
            return null;
        });
    }

    public async Task<T> TraceAsync<T>(string name, Func<Run, Task<T>> body)
    {
        var run = StartRun(name);
        var previous = Current.Value;
        Current.Value = run;
        try
        {
            var result = await body(run).ConfigureAwait(false);
            await run.EndAsync(RunStatus.Success).ConfigureAwait(false);
            return result;
        }
        catch (Exception e)
        {
            Run.Outcome(e, out var status, out var error);
            await run.EndAsync(status, error).ConfigureAwait(false);
            throw;
        }
        finally
        {
            Current.Value = previous;
        }
    }

    public async Task TraceAsync(string name, Func<Run, Task> body)
    {
        await TraceAsync<object?>(name, async run =>
        {
            await body(run).ConfigureAwait(false);
            return null;
        }).ConfigureAwait(false);
    }

    public void Dispose()
    {
        _transport.Dispose();
    }
}
