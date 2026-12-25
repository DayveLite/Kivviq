using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Kivviq.Tests;

/// <summary>Unique strings that stand in for private customer content.</summary>
internal static class Canaries
{
    public const string Prompt = "CANARY-PROMPT-7f3a91";
    public const string System = "CANARY-SYSTEM-2b8c44";
    public const string Response = "CANARY-RESPONSE-91d0e5";
    public const string ToolArg = "CANARY-TOOLARG-5a6f12";
    public const string ToolResult = "CANARY-TOOLRESULT-c3e870";
    public const string Exception = "CANARY-EXCEPTION-48b2d9";
    public const string Email = "jane.doe.CANARY@example.com";
    public const string Label = "CANARY customer Jane Doe";

    public static readonly string[] All = { Prompt, System, Response, ToolArg, ToolResult, Exception, Email, Label };
}

/// <summary>Stands in for the network: records the exact bytes of every request.</summary>
internal sealed class Wire : HttpMessageHandler
{
    private readonly object _gate = new();
    private readonly List<Seen> _seen = new();

    public sealed record Seen(string Method, string Path, string? Auth, string? ContentType, byte[] Bytes)
    {
        public string Text => Encoding.UTF8.GetString(Bytes);
    }

    /// <summary>Called with the 0-based request index. Default: 200.</summary>
    public Func<int, HttpResponseMessage>? Responder { get; set; }

    /// <summary>If set, each request waits this long (until cancelled) before it is answered.</summary>
    public TimeSpan? Delay { get; set; }

    public IReadOnlyList<Seen> Requests
    {
        get
        {
            lock (_gate)
            {
                return _seen.ToArray();
            }
        }
    }

    public static HttpResponseMessage Status(HttpStatusCode code) =>
        new HttpResponseMessage(code) { Content = new StringContent("{\"accepted\":1}", Encoding.UTF8, "application/json") };

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var bytes = request.Content is null
            ? Array.Empty<byte>()
            : await request.Content.ReadAsByteArrayAsync(cancellationToken).ConfigureAwait(false);

        int index;
        lock (_gate)
        {
            index = _seen.Count;
            _seen.Add(new Seen(
                request.Method.Method,
                request.RequestUri!.AbsolutePath,
                request.Headers.Authorization?.ToString(),
                request.Content?.Headers.ContentType?.ToString(),
                bytes));
        }

        if (Delay.HasValue)
        {
            await Task.Delay(Delay.Value, cancellationToken).ConfigureAwait(false);
        }

        return Responder is null ? Status(HttpStatusCode.OK) : Responder(index);
    }

    public List<JsonElement> Events()
    {
        var list = new List<JsonElement>();
        foreach (var request in Requests)
        {
            using var doc = JsonDocument.Parse(request.Bytes);
            foreach (var evt in doc.RootElement.GetProperty("events").EnumerateArray())
            {
                list.Add(evt.Clone());
            }
        }
        return list;
    }

    public List<string> Types() => Events().Select(e => e.GetProperty("type").GetString()!).ToList();

    public List<JsonElement> Of(string type) =>
        Events().Where(e => e.GetProperty("type").GetString() == type).ToList();

    /// <summary>Everything that went over the wire, as text.</summary>
    public string Raw => string.Join("\n", Requests.Select(r => r.Text));
}

internal static class Fx
{
    public const string Key = "kvq_x";

    public static KivviqClient Client(Wire wire, Action<string>? debug = null, string? environment = "production", TimeSpan? timeout = null)
    {
        return new KivviqClient(new KivviqOptions
        {
            ApiKey = Key,
            BackendUrl = "http://kivviq.test/",
            Environment = environment,
            Handler = wire,
            Debug = debug,
            Timeout = timeout ?? TimeSpan.FromSeconds(5),
            RetryDelay = TimeSpan.Zero,
        });
    }

    public static string Str(this JsonElement e, string name) => e.GetProperty(name).GetString()!;

    public static bool Has(this JsonElement e, string name) => e.TryGetProperty(name, out _);
}

/// <summary>An exception that fails the test if anything reads its text.</summary>
internal sealed class TripwireException : Exception
{
    public override string Message => throw new InvalidOperationException("Message was read");
    public override string? StackTrace => throw new InvalidOperationException("StackTrace was read");
    public override System.Collections.IDictionary Data => throw new InvalidOperationException("Data was read");
    public override string ToString() => throw new InvalidOperationException("ToString was read");
}

internal sealed class RateLimitError : Exception
{
    public RateLimitError(string message) : base(message) { }
    public int StatusCode => 429;
}

internal sealed class StatusError : Exception
{
    public StatusError(int status) : base("body text that must never be read") { Status = status; }
    public int Status { get; }
}

internal sealed class WeirdError : Exception
{
    public WeirdError(string message) : base(message) { }
}

internal sealed class CodedError : Exception
{
    public string Code => "rate_limit_exceeded";
}

internal sealed class FreeCodeError : Exception
{
    public string Code => "please contact jane@example.com";
}

internal sealed class Boxed<T> : Exception
{
}

/// <summary>A small checker for telemetry-v1.schema.json: required and allowed fields, types, enums, patterns, bounds.</summary>
internal static class Schema
{
    private static readonly Lazy<JsonDocument> Doc = new(Load);

    private static JsonDocument Load()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null)
        {
            var path = Path.Combine(dir.FullName, "schemas", "telemetry-v1.schema.json");
            if (File.Exists(path)) return JsonDocument.Parse(File.ReadAllText(path));
            dir = dir.Parent;
        }
        throw new FileNotFoundException("schemas/telemetry-v1.schema.json was not found above the test directory");
    }

    public static JsonElement Root => Doc.Value.RootElement;
    public static JsonElement Defs => Root.GetProperty("$defs");

    public static List<string> Validate(JsonElement evt)
    {
        var errors = new List<string>();
        if (evt.ValueKind != JsonValueKind.Object || !evt.TryGetProperty("type", out var typeProp) || typeProp.ValueKind != JsonValueKind.String)
        {
            errors.Add("not an event object with a type");
            return errors;
        }
        if (!Defs.TryGetProperty(typeProp.GetString()!, out var def))
        {
            errors.Add("unknown event type");
            return errors;
        }

        var props = def.GetProperty("properties");
        foreach (var required in def.GetProperty("required").EnumerateArray())
        {
            if (!evt.TryGetProperty(required.GetString()!, out _)) errors.Add("missing " + required.GetString());
        }
        foreach (var member in evt.EnumerateObject())
        {
            if (!props.TryGetProperty(member.Name, out var rule))
            {
                errors.Add("field not in the contract: " + member.Name);
                continue;
            }
            CheckValue(member.Name, member.Value, rule, errors);
        }
        return errors;
    }

    private static void CheckValue(string name, JsonElement value, JsonElement rule, List<string> errors)
    {
        if (rule.TryGetProperty("const", out var constant) && constant.ToString() != value.ToString())
        {
            errors.Add(name + ": wrong constant");
        }

        if (rule.TryGetProperty("type", out var type))
        {
            var ok = type.GetString() switch
            {
                "string" => value.ValueKind == JsonValueKind.String,
                "integer" => value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out _),
                "boolean" => value.ValueKind == JsonValueKind.True || value.ValueKind == JsonValueKind.False,
                _ => true,
            };
            if (!ok) errors.Add(name + ": wrong type");
        }

        if (value.ValueKind == JsonValueKind.String)
        {
            var text = value.GetString()!;
            if (rule.TryGetProperty("enum", out var allowed))
            {
                var found = false;
                foreach (var item in allowed.EnumerateArray())
                {
                    if (item.ValueKind == JsonValueKind.String && item.GetString() == text) found = true;
                }
                if (!found) errors.Add(name + ": not in enum");
            }
            if (rule.TryGetProperty("pattern", out var pattern) && !Regex.IsMatch(text, pattern.GetString()!))
            {
                errors.Add(name + ": pattern mismatch");
            }
            if (rule.TryGetProperty("not", out var negation) && negation.TryGetProperty("anyOf", out var banned))
            {
                foreach (var item in banned.EnumerateArray())
                {
                    if (Regex.IsMatch(text, item.GetProperty("pattern").GetString()!)) errors.Add(name + ": looks private");
                }
            }
        }

        if (value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out var number))
        {
            if (rule.TryGetProperty("minimum", out var min) && number < min.GetInt64()) errors.Add(name + ": below minimum");
            if (rule.TryGetProperty("maximum", out var max) && number > max.GetInt64()) errors.Add(name + ": above maximum");
        }
    }

    public static void AssertValid(IEnumerable<JsonElement> events)
    {
        var list = events.ToList();
        Xunit.Assert.NotEmpty(list);
        foreach (var evt in list)
        {
            var errors = Validate(evt);
            Xunit.Assert.True(errors.Count == 0, string.Join("; ", errors));
        }
    }
}
