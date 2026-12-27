# Kivviq (C# / .NET 8)

    dotnet add package Kivviq

Version 0.3.0. No dependencies beyond the .NET 8 base library.

```csharp
using Kivviq;

using var kivviq = new KivviqClient(); // reads KIVVIQ_API_KEY, KIVVIQ_BACKEND_URL, KIVVIQ_ENVIRONMENT

var answer = await kivviq.TraceAsync("support-agent", async run =>
{
    return await run.ToolAsync("web_search", async () =>
    {
        var started = DateTimeOffset.UtcNow;
        var response = await CallYourModelAsync(prompt);   // your code; Kivviq never sees prompt or response
        run.RecordLlmCall(new LlmCall                       // counts and names only
        {
            Provider = "anthropic",
            Model = "claude-sonnet-5-5",
            Started = started,
            Duration = DateTimeOffset.UtcNow - started,
            TokensIn = response.Usage.InputTokens,
            TokensOut = response.Usage.OutputTokens,
            StopReason = response.StopReason,
        });
        return response.Text;
    });
});
```

.NET has no safe way to patch provider clients, so model calls are recorded explicitly with
`run.RecordLlmCall`. For finer control use `var run = kivviq.StartRun("name")`, then `run.Tool`,
`run.ToolAsync`, `run.StartTool`, `run.RecordLlmCall`, `run.Retry`, and finally
`run.End(RunStatus.Success)` (or `RunStatus.Error` / `RunStatus.Cancelled` with the exception).
`StartRun` never touches the network; events are buffered and sent when the run ends (or every 50
events, in requests of at most 100 events and under 64 KB). Disposing a run that was never ended closes
it as `cancelled`.

LLM calls and tool calls made inside `run.Tool(...)` / `run.ToolAsync(...)` (in the same async flow) are
children of that tool's span. Everything is safe for concurrent use. Telemetry never throws into your
program: if the backend is down your code runs normally. Set `KivviqOptions.Debug` to see short notes
about telemetry problems (fixed text, exception type names and HTTP status codes only).

## What is recorded

Operational metadata only:

- when a run, model call or tool call started and how long it took
- agent, model and tool **names** (plain labels), the provider (from a fixed list) and the environment label
- token counts, the number of tools offered, the number of tool calls the model asked for
- stop reason, mapped onto a fixed list (`stop`, `length`, `tool_use`, `content_filter`, `error`, `other`)
- retries: attempt number, delay, and the error *category*
- failures: a category (`timeout`, `rate_limit`, `auth`, `network`, `provider_error`, `validation`,
  `tool_error`, `internal`, `unknown`), the exception's .NET type name (for example `HttpRequestException`),
  and an HTTP status or a code from a fixed list of provider error codes

## What is never recorded

Prompts, system prompts, model responses, tool arguments, tool results, exception messages, retrieved
documents, and arbitrary payloads. This is a permanent product rule, not a setting. There is no method in
the package that accepts such content, no dictionary or `object` parameter anywhere, and every value is
checked against the rules in the telemetry contract (`docs/TELEMETRY-CONTRACT.md` in the Kivviq repository) before it leaves
your process. Content is never collected and then redacted; it is never collected.

Names that are not plain labels (letters, digits and `_ . : / -`, up to 64 characters, and nothing that
looks like an email, a long number, a token or a UUID) are recorded as `unknown`.

Exceptions in particular: Kivviq never reads `Message`, `ToString()`, `InnerException` or `StackTrace`. It
uses the type name, `TimeoutException` and a `TaskCanceledException` that your own token did not cancel
(timeout), `HttpRequestException` (network), and an integer status from `HttpRequestException.StatusCode`
or an integer / `HttpStatusCode` property named `StatusCode`, `HttpStatus` or `Status`. A provider error
code (a string `ErrorCode` or `Code` property) is sent only if it is on the fixed list.

## Upgrading from 0.1.x

0.3.0 is a breaking change, on purpose.

| 0.1.x | 0.3.0 |
| --- | --- |
| `StartRunAsync(name, metadata)` (a network call) | `StartRun(name)`: no metadata, no network |
| `run.LogAsync(message)`, `run.EventAsync(type, name, payload)` | removed: Kivviq no longer records free text |
| `run.LlmCallAsync(provider, model, response, ..., messages, error)` | `run.RecordLlmCall(new LlmCall { ... })`: no response, no messages |
| `run.EndAsync(status, errorMessage)` | `run.End(status, exception)` / `run.EndAsync(status, exception)`: the message is never read |
| `EventTypes.UserInput`, `Output`, `LlmCall`, `ToolCall` | removed; the eight typed events are `AgentStart`, `AgentEnd`, `LlmRequest`, `LlmResponse`, `ToolStart`, `ToolEnd`, `Error`, `Retry` |
| `KivviqOptions.OnError(Exception)` | `KivviqOptions.Debug(string)`, fixed text only |
| `TraceAsync` recorded `e.Message` | records the exception category and type name only |

Data sent by 0.1.x was in a different format and is not converted. The backend accepts 0.3.0 batches at
`POST /api/v1/telemetry/batch`.

Telemetry is sent with an event id on every event, so a failed batch is safely sent once more (after a
network error or a 5xx answer) and never more than once.

## Testing

`dotnet test Kivviq.Tests` runs the unit tests (privacy canaries on the exact bytes sent, sanitizer, event
allowlists checked against `schemas/telemetry-v1.schema.json`, run lifecycle, transport).
`python3 schemas/conformance/run.py dotnet` runs the cross-language conformance scenario through
`conformance.sh`.
