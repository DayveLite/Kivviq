using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;

namespace Kivviq;

/// <summary>Event types accepted by the backend. Anything else is rejected with a 422.</summary>
public static class EventTypes
{
    public const string LlmCall = "LLM_CALL";
    public const string ToolCall = "TOOL_CALL";
    public const string UserInput = "USER_INPUT";
    public const string Output = "OUTPUT";
    public const string Error = "ERROR";
}

public sealed class KivviqOptions
{
    /// <summary>Falls back to the KIVVIQ_API_KEY environment variable.</summary>
    public string? ApiKey { get; set; }

    /// <summary>Falls back to KIVVIQ_BACKEND_URL, then the hosted Kivviq backend.</summary>
    public string? BackendUrl { get; set; }

    public TimeSpan Timeout { get; set; } = TimeSpan.FromSeconds(5);

    /// <summary>Receives telemetry failures. Default: ignore.</summary>
    public Action<Exception>? OnError { get; set; }

    /// <summary>For tests: replace the network layer.</summary>
    public HttpMessageHandler? Handler { get; set; }
}

/// <summary>
/// Records what your AI agent does, step by step. Telemetry never breaks your
/// program: if the backend is down, your code runs normally and the failure is
/// passed to OnError.
/// </summary>
public sealed class KivviqClient
{
    private static readonly AsyncLocal<Run?> Current = new();

    private readonly HttpClient _http;
    private readonly string _apiKey;
    private readonly string _baseUrl;
    private readonly Action<Exception> _onError;

    public KivviqClient(KivviqOptions? options = null)
    {
        options ??= new KivviqOptions();
        var key = options.ApiKey ?? Environment.GetEnvironmentVariable("KIVVIQ_API_KEY");
        if (string.IsNullOrWhiteSpace(key))
        {
            throw new ArgumentException("Kivviq: ApiKey is required (or set KIVVIQ_API_KEY)");
        }

        var url = options.BackendUrl ?? Environment.GetEnvironmentVariable("KIVVIQ_BACKEND_URL");
        if (string.IsNullOrWhiteSpace(url)) url = "https://kivviq.ethiodeploy.app";

        _apiKey = key;
        _baseUrl = url.TrimEnd('/');
        _onError = options.OnError ?? (_ => { });
        _http = options.Handler is null ? new HttpClient() : new HttpClient(options.Handler);
        _http.Timeout = options.Timeout;
    }

    /// <summary>The run active in the current async flow, or null.</summary>
    public static Run? CurrentRun => Current.Value;

    public async Task<Run> StartRunAsync(string name, IDictionary<string, object?>? metadata = null)
    {
        var body = new Dictionary<string, object?> { ["name"] = name };
        if (metadata is not null) body["metadata"] = metadata;

        string? id = null;
        var text = await SendAsync(HttpMethod.Post, "/api/v1/runs", body).ConfigureAwait(false);
        if (text is not null)
        {
            try
            {
                using var doc = JsonDocument.Parse(text);
                id = doc.RootElement.GetProperty("id").GetString();
            }
            catch (Exception e)
            {
                _onError(e);
            }
        }

        return new Run(this, id);
    }

    /// <summary>Runs the task as one traced run. Exceptions are recorded and re-thrown unchanged.</summary>
    public async Task<T> TraceAsync<T>(string name, Func<Run, Task<T>> task)
    {
        var run = await StartRunAsync(name).ConfigureAwait(false);
        var previous = Current.Value;
        Current.Value = run;
        try
        {
            var result = await task(run).ConfigureAwait(false);
            await run.EndAsync("success").ConfigureAwait(false);
            return result;
        }
        catch (Exception e)
        {
            await run.EventAsync(EventTypes.Error, "error", new Dictionary<string, object?>
            {
                ["error_type"] = e.GetType().Name,
                ["message"] = e.Message,
            }).ConfigureAwait(false);
            await run.EndAsync("error", e.Message).ConfigureAwait(false);
            throw;
        }
        finally
        {
            Current.Value = previous;
        }
    }

    public async Task TraceAsync(string name, Func<Run, Task> task)
    {
        await TraceAsync<bool>(name, async run =>
        {
            await task(run).ConfigureAwait(false);
            return true;
        }).ConfigureAwait(false);
    }

    internal async Task<string?> SendAsync(HttpMethod method, string path, object body)
    {
        try
        {
            using var request = new HttpRequestMessage(method, _baseUrl + path)
            {
                Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json"),
            };
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _apiKey);
            using var response = await _http.SendAsync(request).ConfigureAwait(false);
            if (!response.IsSuccessStatusCode)
            {
                throw new HttpRequestException($"Kivviq backend returned {(int)response.StatusCode}");
            }

            return await response.Content.ReadAsStringAsync().ConfigureAwait(false);
        }
        catch (Exception e)
        {
            _onError(e);
            return null;
        }
    }
}

/// <summary>One traced execution. When the backend was unreachable, Id is null and every method does nothing.</summary>
public sealed class Run
{
    private readonly KivviqClient _client;

    internal Run(KivviqClient client, string? id)
    {
        _client = client;
        Id = id;
    }

    public string? Id { get; }

    public async Task EventAsync(string type, string name, IDictionary<string, object?>? payload = null)
    {
        if (Id is null) return;
        var body = new Dictionary<string, object?>
        {
            ["type"] = type,
            ["name"] = name,
            ["payload"] = payload ?? new Dictionary<string, object?>(),
        };
        await _client.SendAsync(HttpMethod.Post, $"/api/v1/runs/{Id}/events", body).ConfigureAwait(false);
    }

    public Task LogAsync(string message) =>
        EventAsync(EventTypes.UserInput, "log", new Dictionary<string, object?> { ["message"] = message });

    /// <summary>Record a model call from any provider, in the shape every Kivviq SDK uses.</summary>
    public Task LlmCallAsync(
        string provider,
        string model,
        string? response,
        int? tokensIn = null,
        int? tokensOut = null,
        long durationMs = 0,
        IEnumerable<IDictionary<string, object?>>? messages = null,
        Exception? error = null)
    {
        var p = new Dictionary<string, object?>
        {
            ["provider"] = provider,
            ["model"] = model,
            ["messages"] = messages ?? Array.Empty<IDictionary<string, object?>>(),
            ["response"] = response,
            ["duration_ms"] = durationMs,
        };
        if (tokensIn is not null) p["tokens_in"] = tokensIn;
        if (tokensOut is not null) p["tokens_out"] = tokensOut;
        if (tokensIn is not null || tokensOut is not null)
        {
            p["tokens_total"] = (tokensIn ?? 0) + (tokensOut ?? 0);
        }

        if (error is not null)
        {
            p["error"] = new Dictionary<string, object?>
            {
                ["type"] = error.GetType().Name,
                ["message"] = error.Message,
            };
        }

        return EventAsync(EventTypes.LlmCall, $"{provider}/{model}", p);
    }

    public async Task EndAsync(string status, string? errorMessage = null)
    {
        if (Id is null) return;
        var body = new Dictionary<string, object?> { ["status"] = status };
        if (errorMessage is not null) body["error_message"] = errorMessage;
        await _client.SendAsync(HttpMethod.Patch, $"/api/v1/runs/{Id}", body).ConfigureAwait(false);
    }
}
