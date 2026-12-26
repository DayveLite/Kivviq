using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;
using Xunit;

namespace Kivviq.Tests;

public class TransportTests
{
    private static Run Finished(KivviqClient client, out bool sent)
    {
        var run = client.StartRun("agent");
        sent = run.End();
        return run;
    }

    [Fact]
    public void The_request_has_the_bearer_key_and_the_batch_shape()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        Finished(client, out var sent);

        Assert.True(sent);
        var request = Assert.Single(wire.Requests);
        Assert.Equal("Bearer kvq_x", request.Auth);
        Assert.Equal("/api/v1/telemetry/batch", request.Path);
        using var doc = JsonDocument.Parse(request.Bytes);
        Assert.Equal(1, doc.RootElement.GetProperty("schema_version").GetInt32());
        Assert.Equal(JsonValueKind.Array, doc.RootElement.GetProperty("events").ValueKind);
        Assert.Equal(2, doc.RootElement.EnumerateObject().Count());
        Assert.DoesNotContain(Fx.Key, request.Text);
    }

    [Fact]
    public void A_5xx_is_retried_once_with_the_identical_body()
    {
        var wire = new Wire { Responder = i => i == 0 ? Wire.Status(HttpStatusCode.InternalServerError) : Wire.Status(HttpStatusCode.OK) };
        using var client = Fx.Client(wire);
        Finished(client, out var sent);

        Assert.True(sent);
        Assert.Equal(2, wire.Requests.Count);
        Assert.Equal(wire.Requests[0].Bytes, wire.Requests[1].Bytes);
    }

    [Fact]
    public void A_network_error_is_retried_once()
    {
        var wire = new Wire { Responder = i => i == 0 ? throw new HttpRequestException("down") : Wire.Status(HttpStatusCode.OK) };
        using var client = Fx.Client(wire);
        Finished(client, out var sent);
        Assert.True(sent);
        Assert.Equal(2, wire.Requests.Count);
    }

    [Fact]
    public void It_gives_up_after_one_retry_and_never_throws()
    {
        var wire = new Wire { Responder = _ => Wire.Status(HttpStatusCode.ServiceUnavailable) };
        using var client = Fx.Client(wire);
        Finished(client, out var sent);
        Assert.False(sent);
        Assert.Equal(2, wire.Requests.Count);
    }

    [Fact]
    public void A_4xx_is_not_retried()
    {
        var wire = new Wire { Responder = _ => Wire.Status(HttpStatusCode.BadRequest) };
        using var client = Fx.Client(wire);
        Finished(client, out var sent);
        Assert.False(sent);
        Assert.Single(wire.Requests);
    }

    [Fact]
    public void An_unexpected_handler_failure_is_swallowed_and_not_retried()
    {
        var wire = new Wire { Responder = _ => throw new InvalidOperationException(Canaries.Exception) };
        var notes = new List<string>();
        using var client = Fx.Client(wire, notes.Add);
        Finished(client, out var sent);
        Assert.False(sent);
        Assert.Single(wire.Requests);
        Assert.DoesNotContain(Canaries.Exception, string.Join("\n", notes));
    }

    [Fact]
    public async Task A_timeout_is_retried_once_then_reported_as_false()
    {
        var wire = new Wire { Delay = TimeSpan.FromSeconds(30) };
        using var client = Fx.Client(wire, timeout: TimeSpan.FromMilliseconds(100));
        var run = client.StartRun("agent");
        Assert.False(await run.EndAsync());
        Assert.Equal(2, wire.Requests.Count);
    }

    [Fact]
    public void Notes_contain_only_type_names_and_status_codes()
    {
        var wire = new Wire { Responder = _ => Wire.Status(HttpStatusCode.BadGateway) };
        var notes = new List<string>();
        using var client = Fx.Client(wire, notes.Add);
        Finished(client, out _);
        Assert.Contains(notes, n => n.Contains("502"));
        Assert.DoesNotContain(notes, n => n.Contains(Fx.Key) || n.Contains("kivviq.test"));
    }

    [Fact]
    public void A_throwing_debug_callback_does_not_affect_the_host()
    {
        var wire = new Wire { Responder = _ => Wire.Status(HttpStatusCode.BadRequest) };
        using var client = Fx.Client(wire, _ => throw new InvalidOperationException("callback failed"));
        Finished(client, out var sent);
        Assert.False(sent);
    }

    [Fact]
    public void Starting_a_run_never_touches_the_network()
    {
        var wire = new Wire { Responder = _ => throw new InvalidOperationException("network was used") };
        using var client = Fx.Client(wire);
        var run = client.StartRun("agent");
        run.Tool("t", () => { });
        run.Retry(1);
        Assert.Empty(wire.Requests);
    }

    [Fact]
    public void Telemetry_failures_never_reach_the_host_even_while_a_traced_function_runs()
    {
        var wire = new Wire { Responder = _ => throw new HttpRequestException("down") };
        using var client = Fx.Client(wire);
        var result = client.Trace("agent", run => run.Tool("t", () => "ok"));
        Assert.Equal("ok", result);
    }

    [Fact]
    public void A_missing_key_is_a_configuration_error()
    {
        var saved = Environment.GetEnvironmentVariable("KIVVIQ_API_KEY");
        try
        {
            Environment.SetEnvironmentVariable("KIVVIQ_API_KEY", null);
            Assert.Throws<ArgumentException>(() => new KivviqClient(new KivviqOptions { ApiKey = "  " }));
        }
        finally
        {
            Environment.SetEnvironmentVariable("KIVVIQ_API_KEY", saved);
        }
    }
}

public class PrivacyTests
{
    private static string Haystack(Wire wire, List<string> notes) => wire.Raw + "\n" + string.Join("\n", notes);

    private static void AssertClean(Wire wire, List<string> notes)
    {
        var haystack = Haystack(wire, notes);
        foreach (var canary in Canaries.All)
        {
            Assert.DoesNotContain(canary, haystack);
        }
    }

    [Fact]
    public async Task A_realistic_agent_leaks_nothing()
    {
        var wire = new Wire();
        var notes = new List<string>();
        using var client = Fx.Client(wire, notes.Add);

        var answer = await client.TraceAsync("support-agent", async run =>
        {
            // The host's own code handles all the content. Kivviq is told only counts and names.
            var prompt = Canaries.System + " " + Canaries.Prompt + " " + Canaries.Email;
            var reply = Canaries.Response + " " + prompt.Length;
            run.RecordLlmCall(new LlmCall
            {
                Provider = "openai", Model = "gpt-4o-mini", TokensIn = prompt.Length, TokensOut = reply.Length,
                StopReason = "tool_calls", ToolsAvailableCount = 1, ToolCallsRequestedCount = 1,
            });
            await run.ToolAsync("web_search", async () =>
            {
                await Task.Yield();
                _ = Canaries.ToolArg + Canaries.ToolResult;
            });
            return reply;
        });

        Assert.Contains(Canaries.Response, answer); // the host got its answer; Kivviq did not
        Assert.Contains(EventTypes.LlmResponse, wire.Types());
        Assert.Contains(EventTypes.ToolEnd, wire.Types());
        Schema.AssertValid(wire.Events());
        AssertClean(wire, notes);
    }

    [Fact]
    public async Task Failures_leak_nothing()
    {
        var wire = new Wire();
        var notes = new List<string>();
        using var client = Fx.Client(wire, notes.Add);

        await Assert.ThrowsAsync<ArgumentException>(() => client.TraceAsync("agent", async run =>
        {
            var inner = new InvalidOperationException(Canaries.Prompt);
            inner.Data["arg"] = Canaries.ToolArg;
            run.RecordLlmCall(new LlmCall
            {
                Provider = "openai", Model = "gpt-4o-mini",
                Error = new HttpRequestException(Canaries.Prompt + Canaries.Exception, inner, HttpStatusCode.InternalServerError),
            });
            run.Retry(1, new TimeoutException(Canaries.Exception, inner), 100);
            await run.ToolAsync("lookup", async () =>
            {
                await Task.Yield();
                throw new ArgumentException(Canaries.ToolArg + Canaries.Exception, inner);
            });
        }));

        Assert.Equal("error", Assert.Single(wire.Of(EventTypes.AgentEnd)).Str("status"));
        Assert.True(wire.Of(EventTypes.Error).Count >= 3);
        Schema.AssertValid(wire.Events());
        AssertClean(wire, notes);
    }

    [Fact]
    public void Private_labels_are_replaced_everywhere()
    {
        var wire = new Wire();
        var notes = new List<string>();
        using var client = Fx.Client(wire, notes.Add, environment: Canaries.Label);

        var run = client.StartRun(Canaries.Label);
        run.Tool(Canaries.Email, () => { });
        run.RecordLlmCall(new LlmCall { Provider = Canaries.Email, Model = Canaries.Label, StopReason = Canaries.Prompt, Operation = Canaries.Response });
        run.End(RunStatus.Error, new TripwireException());

        Assert.Contains(notes, n => n.Contains("tool name"));
        AssertClean(wire, notes);
    }

    [Fact]
    public async Task Failed_transport_leaks_nothing_into_notes()
    {
        var wire = new Wire { Responder = _ => throw new HttpRequestException(Canaries.Exception + " http://kivviq.test/secret") };
        var notes = new List<string>();
        using var client = Fx.Client(wire, notes.Add);
        var run = client.StartRun("agent");
        Assert.False(await run.EndAsync());
        Assert.NotEmpty(notes);
        AssertClean(wire, notes);
        Assert.DoesNotContain(notes, n => n.Contains("kivviq.test") || n.Contains(Fx.Key));
    }

    [Fact]
    public async Task The_http_body_is_pure_metadata()
    {
        var wire = new Wire();
        using var client = Fx.Client(wire);
        await client.TraceAsync("agent", async run =>
        {
            run.RecordLlmCall(new LlmCall { Provider = "openai", Model = "gpt-4o-mini", TokensIn = 3, TokensOut = 4, StopReason = "stop" });
            await run.ToolAsync("t", async () => await Task.Yield());
        });

        var safe = new Regex(@"^[A-Za-z0-9_.:/\-]{1,64}$|^\d{4}-\d{2}-\d{2}T[\d:.]+Z$");
        var events = wire.Events();
        Assert.NotEmpty(events);
        foreach (var evt in events)
        {
            foreach (var member in evt.EnumerateObject())
            {
                if (member.Value.ValueKind == JsonValueKind.String)
                {
                    Assert.True(safe.IsMatch(member.Value.GetString()!), member.Name + " has an unexpected string value");
                }
            }
        }
    }

    [Fact]
    public void No_public_api_accepts_free_text_or_a_dictionary()
    {
        var forbiddenNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "message", "text", "prompt", "response", "payload", "data", "content", "metadata",
            "arguments", "args", "input", "output", "result", "messages", "errorMessage",
        };

        var problems = new List<string>();
        foreach (var type in typeof(KivviqClient).Assembly.GetExportedTypes())
        {
            const System.Reflection.BindingFlags own = System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.Instance
                | System.Reflection.BindingFlags.Static | System.Reflection.BindingFlags.DeclaredOnly;
            var methods = type.GetMethods(own).Cast<System.Reflection.MethodBase>().Concat(type.GetConstructors());
            foreach (var method in methods)
            {
                foreach (var parameter in method.GetParameters())
                {
                    var t = parameter.ParameterType;
                    var dictionary = typeof(System.Collections.IDictionary).IsAssignableFrom(t)
                        || (t.IsGenericType && t.GetGenericArguments().Any(a => a.IsGenericType && a.GetGenericTypeDefinition() == typeof(KeyValuePair<,>)))
                        || (t.IsGenericType && t.GetInterfaces().Any(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(IDictionary<,>)));
                    if (dictionary || t == typeof(object) || forbiddenNames.Contains(parameter.Name ?? ""))
                    {
                        problems.Add(type.Name + "." + method.Name + "(" + parameter.Name + ")");
                    }
                }
            }
            foreach (var property in type.GetProperties(own))
            {
                if (forbiddenNames.Contains(property.Name) || property.PropertyType == typeof(object)
                    || typeof(System.Collections.IDictionary).IsAssignableFrom(property.PropertyType))
                {
                    problems.Add(type.Name + "." + property.Name);
                }
            }
        }
        Assert.Empty(problems);
    }

    [Fact]
    public void The_only_event_types_are_the_eight_typed_ones()
    {
        var values = typeof(EventTypes).GetFields().Select(f => (string)f.GetRawConstantValue()!).OrderBy(v => v).ToList();
        Assert.Equal(
            new[] { "AGENT_END", "AGENT_START", "ERROR", "LLM_REQUEST", "LLM_RESPONSE", "RETRY", "TOOL_END", "TOOL_START" },
            values);
    }

    [Fact]
    public void The_run_api_has_no_log_or_free_text_method()
    {
        var names = typeof(Run).GetMethods().Select(m => m.Name).ToHashSet();
        Assert.DoesNotContain("Log", names);
        Assert.DoesNotContain("LogAsync", names);
        Assert.DoesNotContain("Event", names);
        Assert.DoesNotContain("EventAsync", names);
        Assert.DoesNotContain("LlmCallAsync", names);
    }
}
