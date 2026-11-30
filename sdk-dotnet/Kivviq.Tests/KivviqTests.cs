using System.Net;
using System.Text;
using System.Text.Json;
using Kivviq;
using Xunit;

namespace Kivviq.Tests;

public class KivviqTests
{
    private sealed record Seen(string Method, string Path, string? Auth, JsonElement Body);

    private sealed class FakeHandler : HttpMessageHandler
    {
        public readonly List<Seen> Requests = new();
        public bool Down;

        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request, CancellationToken cancellationToken)
        {
            if (Down) throw new HttpRequestException("backend down");

            var text = request.Content is null ? "{}" : await request.Content.ReadAsStringAsync(cancellationToken);
            Requests.Add(new Seen(
                request.Method.Method,
                request.RequestUri!.AbsolutePath,
                request.Headers.Authorization?.ToString(),
                JsonDocument.Parse(text).RootElement.Clone()));

            var create = request.Method == HttpMethod.Post && request.RequestUri.AbsolutePath == "/api/v1/runs";
            return new HttpResponseMessage(create ? HttpStatusCode.Created : HttpStatusCode.OK)
            {
                Content = new StringContent(create ? "{\"id\":\"run-1\"}" : "{}", Encoding.UTF8, "application/json"),
            };
        }
    }

    private static KivviqClient Client(FakeHandler h, Action<Exception>? onError = null) =>
        new(new KivviqOptions { ApiKey = "kvq_x", BackendUrl = "http://kivviq.test", Handler = h, OnError = onError });

    [Fact]
    public async Task Trace_records_a_run_with_events_and_ends_success()
    {
        var h = new FakeHandler();
        var result = await Client(h).TraceAsync("agent", async run =>
        {
            Assert.Same(run, KivviqClient.CurrentRun);
            await run.LlmCallAsync("anthropic", "m", "hi", 5, 2);
            await run.LogAsync("hello");
            return "result";
        });

        Assert.Equal("result", result);
        Assert.Equal("Bearer kvq_x", h.Requests[0].Auth);
        Assert.Equal("LLM_CALL", h.Requests[1].Body.GetProperty("type").GetString());
        Assert.Equal(7, h.Requests[1].Body.GetProperty("payload").GetProperty("tokens_total").GetInt32());
        Assert.Equal("USER_INPUT", h.Requests[2].Body.GetProperty("type").GetString());
        Assert.Equal("PATCH", h.Requests[^1].Method);
        Assert.Equal("success", h.Requests[^1].Body.GetProperty("status").GetString());
        Assert.Null(KivviqClient.CurrentRun);
    }

    [Fact]
    public async Task Trace_records_errors_and_rethrows_the_original()
    {
        var h = new FakeHandler();
        var ex = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            Client(h).TraceAsync<int>("agent", _ => throw new InvalidOperationException("tool timed out")));

        Assert.Equal("tool timed out", ex.Message);
        Assert.Equal("ERROR", h.Requests[1].Body.GetProperty("type").GetString());
        Assert.Equal("tool timed out", h.Requests[1].Body.GetProperty("payload").GetProperty("message").GetString());
        Assert.Equal("error", h.Requests[2].Body.GetProperty("status").GetString());
    }

    [Fact]
    public async Task Backend_down_never_breaks_the_caller()
    {
        var h = new FakeHandler { Down = true };
        var reported = 0;
        var result = await Client(h, _ => reported++).TraceAsync("a", _ => Task.FromResult(42));

        Assert.Equal(42, result);
        Assert.True(reported > 0);
    }

    [Fact]
    public void Missing_key_throws()
    {
        Environment.SetEnvironmentVariable("KIVVIQ_API_KEY", null);
        Assert.Throws<ArgumentException>(() => new KivviqClient(new KivviqOptions()));
    }
}
