using System.Net;
using Xunit;

namespace Kivviq.Tests;

public class SanitizerTests
{
    [Theory]
    [InlineData("support-agent")]
    [InlineData("web_search")]
    [InlineData("gpt-4o-mini-2024-07-18")]
    [InlineData("llama3.1:8b")]
    [InlineData("claude-sonnet-4-5-20250929")]
    [InlineData("models/gemini-2.0-flash")]
    [InlineData("us.anthropic.claude-3-5-sonnet-20241022-v2:0")]
    [InlineData("A")]
    public void Plain_labels_pass(string value)
    {
        Assert.True(Sanitizer.IsSafeLabel(value));
    }

    [Fact]
    public void A_64_character_label_passes_and_a_65_character_one_fails()
    {
        Assert.True(Sanitizer.IsSafeLabel(string.Concat(Enumerable.Repeat("ab-", 21)) + "a"));
        Assert.False(Sanitizer.IsSafeLabel(new string('x', 65)));
        Assert.False(Sanitizer.IsSafeLabel(string.Concat(Enumerable.Repeat("ab-", 22))));
    }

    [Theory]
    [InlineData("")]
    [InlineData(" ")]
    [InlineData("customer Jane Doe")]
    [InlineData("jane@example.com")]
    [InlineData("-leading-dash")]
    [InlineData("summary of the quarterly report")]
    [InlineData("call_08012345678")]
    [InlineData("sk-proj-abcdefghijklmnop")]
    [InlineData("kvq_abcdefghijklmnopqrstuv")]
    [InlineData("eyJhbGciOiJIUzI1NiJ9abc")]
    [InlineData("550e8400-e29b-41d4-a716-446655440000")]
    [InlineData("abc\n")]
    [InlineData("caf\u00e9")]
    public void Private_looking_or_malformed_labels_fail(string value)
    {
        Assert.False(Sanitizer.IsSafeLabel(value));
    }

    [Fact]
    public void Null_and_long_opaque_runs_fail()
    {
        Assert.False(Sanitizer.IsSafeLabel(null));
        Assert.False(Sanitizer.IsSafeLabel(new string('a', 32)));
    }

    [Fact]
    public void CleanLabel_falls_back_to_unknown()
    {
        Assert.Equal("unknown", Sanitizer.CleanLabel("customer Jane Doe jane@example.com"));
        Assert.Equal("unknown", Sanitizer.CleanLabel(null));
        Assert.Equal("search", Sanitizer.CleanLabel("search"));
    }

    [Fact]
    public void Environment_names()
    {
        Assert.Equal("production", Sanitizer.CleanEnvironment("production"));
        Assert.Null(Sanitizer.CleanEnvironment(""));
        Assert.Null(Sanitizer.CleanEnvironment(null));
        Assert.Null(Sanitizer.CleanEnvironment("my secret env"));
        Assert.Null(Sanitizer.CleanEnvironment(new string('x', 33)));
    }

    [Fact]
    public void SafeInt_accepts_only_bounded_integers()
    {
        Assert.Equal(5L, Sanitizer.SafeInt(5, 10));
        Assert.Equal(5L, Sanitizer.SafeInt(5L, 10));
        Assert.Equal(5L, Sanitizer.SafeInt(5.0, 10));
        Assert.Null(Sanitizer.SafeInt(true, 10));
        Assert.Null(Sanitizer.SafeInt(-1, 10));
        Assert.Null(Sanitizer.SafeInt(11, 10));
        Assert.Null(Sanitizer.SafeInt(2.5, 10));
        Assert.Null(Sanitizer.SafeInt("5", 10));
        Assert.Null(Sanitizer.SafeInt(double.NaN, 10));
        Assert.Null(Sanitizer.SafeInt(double.PositiveInfinity, 10));
        Assert.Null(Sanitizer.SafeInt(null, 10));
        Assert.Equal(100L, Sanitizer.SafeInt(100, 599, 100));
        Assert.Null(Sanitizer.SafeInt(99, 599, 100));
    }

    [Fact]
    public void Provider_names()
    {
        Assert.Equal("azure_openai", Sanitizer.CleanProvider("azure-openai"));
        Assert.Equal("openai", Sanitizer.CleanProvider("OpenAI"));
        Assert.Equal("other", Sanitizer.CleanProvider("some customer's provider"));
        Assert.Equal("other", Sanitizer.CleanProvider(null));
    }

    [Theory]
    [InlineData("stop", "stop")]
    [InlineData("end_turn", "stop")]
    [InlineData("max_tokens", "length")]
    [InlineData("tool_calls", "tool_use")]
    [InlineData("STOP", "stop")]
    [InlineData("SAFETY", "content_filter")]
    [InlineData("guardrail_intervened", "content_filter")]
    [InlineData("FinishReason.MAX_TOKENS", "length")]
    [InlineData("who knows", "other")]
    public void Stop_reasons(string raw, string expected)
    {
        Assert.Equal(expected, Sanitizer.NormalizeStopReason(raw));
    }

    [Fact]
    public void Empty_stop_reasons_are_null()
    {
        Assert.Null(Sanitizer.NormalizeStopReason(null));
        Assert.Null(Sanitizer.NormalizeStopReason(""));
    }

    // ── Exceptions ──

    [Fact]
    public void Status_429_is_rate_limit_and_retryable()
    {
        var info = Sanitizer.Categorize(new RateLimitError("x"), "llm");
        Assert.Equal(new ErrorInfo("rate_limit", "RateLimitError", "429", true), info);
    }

    [Theory]
    [InlineData(401, "auth")]
    [InlineData(403, "auth")]
    [InlineData(408, "timeout")]
    [InlineData(504, "timeout")]
    [InlineData(400, "validation")]
    [InlineData(422, "validation")]
    [InlineData(500, "provider_error")]
    [InlineData(503, "provider_error")]
    public void Status_mapping_from_a_Status_property(int status, string category)
    {
        var info = Sanitizer.Categorize(new StatusError(status), "llm");
        Assert.Equal(category, info.Category);
        Assert.Equal(status.ToString(), info.Code);
    }

    [Fact]
    public void HttpRequestException_status_is_used_only_as_a_number()
    {
        var info = Sanitizer.Categorize(new HttpRequestException("secret body", null, HttpStatusCode.TooManyRequests));
        Assert.Equal("rate_limit", info.Category);
        Assert.Equal("429", info.Code);
        Assert.True(info.Retryable);
    }

    [Fact]
    public void HttpRequestException_without_a_status_is_a_network_error()
    {
        var info = Sanitizer.Categorize(new HttpRequestException("secret"));
        Assert.Equal("network", info.Category);
        Assert.Null(info.Code);
        Assert.True(info.Retryable);
    }

    [Fact]
    public void Timeouts_are_timeouts()
    {
        Assert.Equal("timeout", Sanitizer.Categorize(new TimeoutException("x")).Category);
        // What HttpClient throws when its own timeout elapses: the token is not cancelled.
        Assert.Equal("timeout", Sanitizer.Categorize(new TaskCanceledException("x")).Category);
    }

    [Fact]
    public void Cancellation_by_the_caller_is_not_a_timeout()
    {
        using var cts = new CancellationTokenSource();
        cts.Cancel();
        var info = Sanitizer.Categorize(new TaskCanceledException("x", null, cts.Token), "tool");
        Assert.Equal("tool_error", info.Category);
    }

    [Fact]
    public void Name_mapping()
    {
        Assert.Equal("validation", Sanitizer.Categorize(new ArgumentException("x")).Category);
        Assert.Equal("validation", Sanitizer.Categorize(new FormatException("x")).Category);
    }

    [Fact]
    public void The_generic_bucket_depends_on_context()
    {
        Assert.Equal("provider_error", Sanitizer.Categorize(new WeirdError("x"), "llm").Category);
        Assert.Equal("tool_error", Sanitizer.Categorize(new WeirdError("x"), "tool").Category);
        Assert.Equal("unknown", Sanitizer.Categorize(new WeirdError("x"), "internal").Category);
    }

    [Fact]
    public void An_argument_error_in_a_tool_is_a_tool_error()
    {
        Assert.Equal("tool_error", Sanitizer.Categorize(new ArgumentException("x"), "tool").Category);
    }

    [Fact]
    public void Message_ToString_StackTrace_Data_and_inner_text_are_never_read()
    {
        // TripwireException throws if any of them is touched.
        foreach (var context in new[] { "llm", "tool", "internal" })
        {
            var info = Sanitizer.Categorize(new TripwireException(), context);
            Assert.Equal("TripwireException", info.ExceptionClass);
        }
    }

    [Fact]
    public void The_message_is_never_in_the_result()
    {
        var inner = new InvalidOperationException(Canaries.Prompt);
        var exc = new ArgumentException(Canaries.Exception + " " + Canaries.Email, inner);
        exc.Data["k"] = Canaries.Response;
        var info = Sanitizer.Categorize(exc, "tool");
        var text = string.Join("|", info.Category, info.ExceptionClass, info.Code, info.Retryable);
        foreach (var canary in Canaries.All)
        {
            Assert.DoesNotContain(canary, text);
        }
    }

    [Fact]
    public void Provider_code_only_from_the_fixed_vocabulary()
    {
        Assert.Equal("rate_limit_exceeded", Sanitizer.Categorize(new CodedError()).Code);
        Assert.Null(Sanitizer.Categorize(new FreeCodeError()).Code);
    }

    [Fact]
    public void Odd_class_names_are_replaced()
    {
        Assert.Equal("Exception", Sanitizer.Categorize(new Boxed<int>()).ExceptionClass);
    }
}
