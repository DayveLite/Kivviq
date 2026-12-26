// .NET side of the cross-language conformance scenario. See schemas/conformance/SCENARIO.md.
// Stdout carries only JSON lines (one per request the local server received).
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using Kivviq;

var canaries = JsonSerializer.Deserialize<Dictionary<string, string>>(
    System.Environment.GetEnvironmentVariable("KIVVIQ_CANARIES") ?? "{}") ?? new Dictionary<string, string>();

// 1. A local HTTP server on an ephemeral port that records every request.
int port;
using (var probe = new TcpListener(IPAddress.Loopback, 0))
{
    probe.Start();
    port = ((IPEndPoint)probe.LocalEndpoint).Port;
    probe.Stop();
}

var listener = new HttpListener();
listener.Prefixes.Add($"http://127.0.0.1:{port}/");
listener.Start();

var captured = new List<string>();
var captureLock = new object();
var serverThread = new Thread(() =>
{
    while (true)
    {
        HttpListenerContext context;
        try
        {
            context = listener.GetContext();
        }
        catch (Exception)
        {
            break; // listener stopped
        }

        try
        {
            string body;
            using (var reader = new StreamReader(context.Request.InputStream, Encoding.UTF8))
            {
                body = reader.ReadToEnd();
            }

            using var doc = JsonDocument.Parse(body);
            var accepted = doc.RootElement.GetProperty("events").GetArrayLength();
            var line = JsonSerializer.Serialize(new Dictionary<string, object?>
            {
                ["path"] = context.Request.Url!.AbsolutePath,
                ["authorization"] = context.Request.Headers["Authorization"],
                ["body"] = doc.RootElement.Clone(),
            });
            lock (captureLock)
            {
                captured.Add(line);
            }

            var answer = Encoding.UTF8.GetBytes("{\"accepted\":" + accepted + "}");
            context.Response.StatusCode = 200;
            context.Response.ContentType = "application/json";
            context.Response.ContentLength64 = answer.Length;
            context.Response.OutputStream.Write(answer, 0, answer.Length);
            context.Response.Close();
        }
        catch (Exception e)
        {
            Console.Error.WriteLine("conformance server error: " + e.GetType().Name);
            try { context.Response.Abort(); } catch (Exception) { }
        }
    }
});
serverThread.IsBackground = true;
serverThread.Start();

// 2. A client with key kvq_conformance and environment "test".
using var client = new KivviqClient(new KivviqOptions
{
    ApiKey = "kvq_conformance",
    BackendUrl = $"http://127.0.0.1:{port}",
    Environment = "test",
});

// 3. The run. The .NET API has no metadata or message parameter to pass canaries to.
var run = client.StartRun("conformance-agent");

// 4. A tool that receives canaries and returns one; the SDK never sees them.
static string Search(string prompt, string arg, string result) => result;

run.Tool("search_tool", () =>
{
    Search(canaries["prompt"], canaries["tool_arg"], canaries["tool_result"]);
    run.RecordLlmCall(new LlmCall
    {
        Provider = "openai",
        Model = "gpt-4o",
        Operation = "chat",
        TokensIn = 11,
        TokensOut = 7,
        StopReason = "stop",
    });
});

// 5. A tool named with an email canary whose body throws.
Exception? failure = null;
Action boom = () => { throw new ConformanceError(canaries["exception"]); };
try
{
    run.Tool(canaries["email"], boom);
}
catch (ConformanceError e)
{
    failure = e;
}

// 6. A retry caused by a timeout-class error.
run.Retry(1, new TimeoutException(canaries["exception"]), 250);

// 7. A failed LLM call caused by a timeout-class error.
run.RecordLlmCall(new LlmCall
{
    Provider = "anthropic",
    Model = "claude-sonnet-5-5",
    Error = new TimeoutException(canaries["response"]),
});

// 8. End with an error.
run.End(RunStatus.Error, failure);

// 9. Stop the server and print one line per captured request.
listener.Stop();
listener.Close();
serverThread.Join(2000);

lock (captureLock)
{
    foreach (var line in captured)
    {
        Console.Out.WriteLine(line);
    }
}
Console.Out.Flush();

internal sealed class ConformanceError : Exception
{
    public ConformanceError(string message) : base(message) { }
}
