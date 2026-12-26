using System.Globalization;
using System.Net;
using System.Reflection;
using System.Text.RegularExpressions;

namespace Kivviq;

/// <summary>What Kivviq may record about an exception.</summary>
internal readonly record struct ErrorInfo(string Category, string ExceptionClass, string? Code, bool Retryable);

/// <summary>
/// The privacy gate. Mirrors sdk/kivviq/sanitize.py.
///
/// Labels must look like plain identifiers and must not look like private data.
/// Exceptions are reduced to a category, a class name and a safe code: the
/// message, ToString(), InnerException and StackTrace are never read.
/// Numbers are accepted only as bounded integers.
/// Nothing here puts a rejected value into a message.
/// </summary>
internal static class Sanitizer
{
    private const RegexOptions Opts = RegexOptions.CultureInvariant;

    // \z (not $) so that a trailing newline does not slip through.
    public static readonly Regex LabelRe = new(@"^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,63}\z", Opts);
    public static readonly Regex EnvRe = new(@"^[A-Za-z0-9][A-Za-z0-9_.-]{0,31}\z", Opts);
    public static readonly Regex CodeRe = new(@"^[A-Za-z0-9_.-]{1,64}\z", Opts);
    public static readonly Regex ClassRe = new(@"^[A-Za-z_][A-Za-z0-9_]{0,79}\z", Opts);

    private static readonly Regex[] PrivatePatterns =
    {
        new(@"[0-9]{10,}", Opts),
        new(@"eyJ[A-Za-z0-9_-]{10,}", Opts),
        new(@"(sk|pk|rk|kvq|ghp|gho|xox[abp])[_-][A-Za-z0-9_-]{12,}", Opts),
        new(@"[A-Za-z0-9]{32,}", Opts),
        new(@"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}", Opts),
    };

    public static readonly HashSet<string> Providers = new(StringComparer.Ordinal)
    {
        "openai", "anthropic", "gemini", "mistral", "ollama", "bedrock",
        "azure_openai", "deepseek", "groq", "together", "fireworks",
        "openrouter", "xai", "perplexity", "other",
    };

    public static readonly HashSet<string> Categories = new(StringComparer.Ordinal)
    {
        "timeout", "rate_limit", "auth", "network", "provider_error",
        "validation", "tool_error", "internal", "unknown",
    };

    public static readonly HashSet<string> StopReasons = new(StringComparer.Ordinal)
    {
        "stop", "length", "tool_use", "content_filter", "error", "other",
    };

    /// <summary>Provider error codes that are fixed vocabulary, never free text.</summary>
    public static readonly HashSet<string> SafeErrorCodes = new(StringComparer.Ordinal)
    {
        "rate_limit_exceeded", "insufficient_quota", "context_length_exceeded",
        "invalid_api_key", "invalid_request_error", "model_not_found",
        "server_error", "overloaded_error", "authentication_error",
        "permission_error", "not_found_error", "rate_limit_error", "api_error",
        "timeout", "ThrottlingException", "ValidationException",
        "AccessDeniedException", "ModelTimeoutException",
        "ServiceUnavailableException", "ModelNotReadyException",
        "InternalServerException", "ResourceNotFoundException",
    };

    private static readonly Dictionary<string, string> StopMap = new(StringComparer.Ordinal)
    {
        ["stop"] = "stop", ["end_turn"] = "stop", ["stop_sequence"] = "stop", ["eos"] = "stop",
        ["length"] = "length", ["max_tokens"] = "length", ["model_length"] = "length",
        ["tool_calls"] = "tool_use", ["tool_use"] = "tool_use", ["function_call"] = "tool_use",
        ["content_filter"] = "content_filter", ["safety"] = "content_filter",
        ["guardrail_intervened"] = "content_filter", ["content_filtered"] = "content_filter",
        ["recitation"] = "content_filter", ["blocklist"] = "content_filter",
        ["error"] = "error",
    };

    public static bool LooksPrivate(string text)
    {
        foreach (var pattern in PrivatePatterns)
        {
            if (pattern.IsMatch(text)) return true;
        }
        return false;
    }

    public static bool IsSafeLabel(string? value, Regex? pattern = null)
    {
        return value is not null
            && (pattern ?? LabelRe).IsMatch(value)
            && !LooksPrivate(value);
    }

    /// <summary>The value if it is a legal label, otherwise the fallback.</summary>
    public static string CleanLabel(string? value, string fallback = "unknown")
    {
        return IsSafeLabel(value) ? value! : fallback;
    }

    public static string? CleanEnvironment(string? value)
    {
        if (string.IsNullOrEmpty(value)) return null;
        return IsSafeLabel(value, EnvRe) ? value : null;
    }

    public static string CleanProvider(string? value)
    {
        var text = (value ?? "").ToLowerInvariant().Replace('-', '_');
        return Providers.Contains(text) ? text : "other";
    }

    private static bool IsIntegral(double d)
    {
        return !double.IsNaN(d) && !double.IsInfinity(d) && Math.Abs(d) < 9e18 && d == Math.Floor(d);
    }

    /// <summary>A bounded integer, or null. Booleans, strings and fractional numbers are refused.</summary>
    public static long? SafeInt(object? value, long hi, long lo = 0)
    {
        long n;
        switch (value)
        {
            case long l: n = l; break;
            case int i: n = i; break;
            case short s: n = s; break;
            case byte b: n = b; break;
            case uint u: n = u; break;
            case ulong ul when ul <= (ulong)long.MaxValue: n = (long)ul; break;
            case double d when IsIntegral(d): n = (long)d; break;
            case float f when IsIntegral(f): n = (long)f; break;
            default: return null;
        }
        return n >= lo && n <= hi ? (long?)n : null;
    }

    public static string? NormalizeStopReason(string? value)
    {
        if (string.IsNullOrEmpty(value)) return null;
        var text = value;
        var dot = text.LastIndexOf('.');
        if (dot >= 0) text = text.Substring(dot + 1);
        text = text.Trim().ToLowerInvariant();
        return StopMap.TryGetValue(text, out var mapped) ? mapped : "other";
    }

    // ── Exceptions -> category, class name, code ──

    private static readonly string[] StatusNames = { "StatusCode", "HttpStatus", "HttpStatusCode", "Status" };
    private static readonly string[] CodeNames = { "ErrorCode", "Code", "ErrorType" };

    /// <summary>
    /// An HTTP status as a number. Only integer-typed or HttpStatusCode-typed
    /// properties are read, never text.
    /// </summary>
    private static int? HttpStatus(Exception exc)
    {
        try
        {
            if (exc is HttpRequestException http && http.StatusCode is HttpStatusCode direct)
            {
                var n = SafeInt((int)direct, 599, 100);
                if (n.HasValue) return (int)n.Value;
            }
        }
        catch (Exception)
        {
            // fall through to the generic lookup
        }

        var type = exc.GetType();
        foreach (var name in StatusNames)
        {
            try
            {
                var prop = type.GetProperty(name, BindingFlags.Public | BindingFlags.Instance);
                if (prop is null || !prop.CanRead || prop.GetIndexParameters().Length != 0) continue;

                object? raw;
                if (prop.PropertyType == typeof(int) || prop.PropertyType == typeof(int?))
                {
                    raw = prop.GetValue(exc);
                }
                else if (prop.PropertyType == typeof(HttpStatusCode) || prop.PropertyType == typeof(HttpStatusCode?))
                {
                    var value = prop.GetValue(exc);
                    raw = value is HttpStatusCode code ? (object)(int)code : null;
                }
                else
                {
                    continue;
                }

                var n = SafeInt(raw, 599, 100);
                if (n.HasValue) return (int)n.Value;
            }
            catch (Exception)
            {
                // a throwing or ambiguous property is simply not a status
            }
        }
        return null;
    }

    /// <summary>A provider's own error code, but only if it is in the fixed vocabulary.</summary>
    private static string? ProviderCode(Exception exc)
    {
        var type = exc.GetType();
        foreach (var name in CodeNames)
        {
            try
            {
                var prop = type.GetProperty(name, BindingFlags.Public | BindingFlags.Instance);
                if (prop is null || !prop.CanRead || prop.PropertyType != typeof(string)
                    || prop.GetIndexParameters().Length != 0) continue;
                if (prop.GetValue(exc) is string text && SafeErrorCodes.Contains(text)) return text;
            }
            catch (Exception)
            {
                // ignore
            }
        }
        return null;
    }

    private static string? CategoryFromStatus(int status)
    {
        if (status == 401 || status == 403) return "auth";
        if (status == 408 || status == 504) return "timeout";
        if (status == 429) return "rate_limit";
        if (status == 400 || status == 404 || status == 409 || status == 413 || status == 422) return "validation";
        if (status >= 500 && status <= 599) return "provider_error";
        return null;
    }

    private static bool ContainsAny(string haystack, params string[] needles)
    {
        foreach (var needle in needles)
        {
            if (haystack.Contains(needle, StringComparison.Ordinal)) return true;
        }
        return false;
    }

    private static string? CategoryFromName(Exception exc)
    {
        // An HttpClient timeout surfaces as a TaskCanceledException whose own token
        // was not cancelled. One cancelled by the caller's token is not a timeout.
        if (exc is TimeoutException) return "timeout";
        if (exc is TaskCanceledException tce && !tce.CancellationToken.IsCancellationRequested) return "timeout";

        var names = new List<string>();
        for (Type? t = exc.GetType(); t is not null; t = t.BaseType)
        {
            names.Add(t.Name.ToLowerInvariant());
        }
        var joined = string.Join(" ", names);

        if (ContainsAny(joined, "timeout", "timedout")) return "timeout";
        if (ContainsAny(joined, "ratelimit", "throttl", "toomanyrequests")) return "rate_limit";
        if (ContainsAny(joined, "authentication", "unauthorized", "forbidden", "permissiondenied", "accessdenied")) return "auth";
        if (ContainsAny(joined, "httprequestexception", "socketexception", "webexception", "connectionerror",
                "connecterror", "networkerror", "dnserror", "sslerror", "socketerror", "brokenpipe", "connectionreset"))
        {
            return "network";
        }
        if (joined.Contains("validation", StringComparison.Ordinal)
            || exc is ArgumentException || exc is FormatException || exc is InvalidCastException)
        {
            return "validation";
        }
        return null;
    }

    /// <summary>
    /// Reduce an exception to what Kivviq may record. context is "llm", "tool" or
    /// "internal" and only decides the generic bucket used when nothing more
    /// specific is known. Never reads Message, ToString(), InnerException or StackTrace.
    /// </summary>
    public static ErrorInfo Categorize(Exception exc, string context = "internal")
    {
        try
        {
            var status = HttpStatus(exc);
            var category = status.HasValue ? CategoryFromStatus(status.Value) : null;
            category ??= CategoryFromName(exc);
            if (category is null)
            {
                category = context == "llm" ? "provider_error" : context == "tool" ? "tool_error" : "unknown";
            }
            else if (category == "validation" && context == "tool" && !status.HasValue)
            {
                category = "tool_error";
            }

            var cls = exc.GetType().Name;
            if (!(ClassRe.IsMatch(cls) && !LooksPrivate(cls))) cls = "Exception";

            string? code = null;
            if (status.HasValue)
            {
                code = status.Value.ToString(CultureInfo.InvariantCulture);
            }
            else
            {
                code = ProviderCode(exc);
            }

            var retryable = category == "timeout" || category == "rate_limit" || category == "network"
                || (status.HasValue && (status.Value == 429 || (status.Value >= 500 && status.Value <= 599)));
            return new ErrorInfo(category, cls, code, retryable);
        }
        catch (Exception)
        {
            return new ErrorInfo("unknown", "Exception", null, false);
        }
    }
}
