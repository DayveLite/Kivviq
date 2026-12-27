# kivviq (Go)

    go get github.com/DayveLite/Kivviq/sdk-go@latest

Version 0.3.0. Standard library only.

```go
import kivviq "github.com/DayveLite/Kivviq/sdk-go"

c, err := kivviq.New(kivviq.Options{}) // reads KIVVIQ_API_KEY, KIVVIQ_BACKEND_URL, KIVVIQ_ENVIRONMENT
if err != nil { /* no API key */ }
defer c.Close() // releases idle connections; Trace has already sent the run

err = c.Trace(ctx, "support-agent", func(ctx context.Context, run *kivviq.Run) error {
    // A tool call: only its name, duration and outcome are recorded.
    if err := run.Tool(ctx, "web_search", func(ctx context.Context) error {
        return search(ctx, query) // your code
    }); err != nil {
        return err
    }

    // A model call: names, timing and counts only.
    started := time.Now()
    resp, err := callYourModel(ctx, prompt) // your code; Kivviq never sees the prompt or the reply
    run.LLMCall(ctx, kivviq.LLMCall{
        Provider: "anthropic", Model: "claude-sonnet-5-5",
        Start: started, Duration: time.Since(started),
        TokensIn: kivviq.Int(resp.Usage.In), TokensOut: kivviq.Int(resp.Usage.Out), // your provider's field names
        StopReason: resp.StopReason, Err: err,
    })
    return err
})
```

Go has no safe way to patch provider clients, so model calls are recorded explicitly with
`run.LLMCall`. For finer control use `ctx, run := c.StartRun(ctx, "name")`, then `run.Tool`, `run.LLMCall`,
`run.Retry` and finally `run.End(kivviq.StatusSuccess, nil)` (or `StatusError` / `StatusCancelled` with the
error). `StartRun` never touches the network; events are buffered and sent when the run ends (or every 50
events).

Tool and model calls made with the `ctx` passed to `Tool` are children of that tool's span. Everything is safe
for concurrent use, and every method is safe on a nil `*Run`.

## What is recorded

Operational metadata only:

- when a run, model call or tool call started and how long it took
- agent, model and tool **names** (plain labels), the provider (from a fixed list) and the environment label
- token counts, the number of tools offered, the number of tool calls the model asked for
- stop reason, mapped onto a fixed list (`stop`, `length`, `tool_use`, `content_filter`, `error`, `other`)
- retries: attempt number, delay, and the error *category*
- failures: a category (`timeout`, `rate_limit`, `auth`, `network`, `provider_error`, `validation`,
  `tool_error`, `internal`, `unknown`), the error's Go type name (for example `deadlineExceededError`), and an
  HTTP status or a code from a fixed list of provider error codes

## What is never recorded

Prompts, system prompts, model responses, tool arguments, tool results, error and exception messages,
retrieved documents, and arbitrary payloads. This is a permanent product rule, not a setting. There is no
function in the package that accepts such content, no map or `any` parameter anywhere, and every value is
checked against the rules in the telemetry contract (`docs/TELEMETRY-CONTRACT.md` in the Kivviq repository) before it leaves
your process. Content is never collected and then redacted; it is never collected.

Error handling in particular: Kivviq never calls `err.Error()`, never formats an error, and never reads an
error's string fields. It uses the concrete type name, `context.DeadlineExceeded` and a `Timeout() bool`
method (timeout), and an integer status from a `StatusCode() int` / `HTTPStatus() int` method or an integer
`StatusCode` / `HTTPStatus` / `Status` field. A provider error code (a `Code` or `Type` field, `Code()` or
`ErrorCode()` method) is sent only if it is on the fixed list.

One thing the SDK cannot know: names are chosen by you. Labels that are sentences, contain spaces, or look like
emails, keys, UUIDs, JWTs or long numbers are replaced with `unknown`, but an identifier such as
`acme_corp_renewal_bot` looks fine to a machine. Do not put customer information in agent, tool or model names.

## Telemetry never breaks your program

Methods do not panic and do not return telemetry errors. If the backend is down or slow, calls return
normally. A batch is retried once, on a network error or a 5xx answer (every event has an `event_id`, so a
repeat is harmless); 4xx answers are not retried. Requests time out after 5 seconds (`Options.Timeout`), so a
send at the 50-event mark, or at `End`, can wait at most about 10 seconds when the backend is unreachable.
Set `Options.Debug` (same shape as `log.Printf`) to see what was dropped. It is given only fixed text, event
and type names and status codes, never a value you passed in.

## Upgrading from earlier versions

0.3.0 is a breaking change; the content paths were removed rather than deprecated.

| before | 0.3 |
|---|---|
| `c.StartRun(ctx, name, metadata)` returns `*Run` | `ctx, run := c.StartRun(ctx, name)`; no metadata |
| `run.Event`, `run.Log`, `Event*` constants (`USER_INPUT`, `OUTPUT`, `LLM_CALL`, `TOOL_CALL`) | removed. Event types are now `AGENT_START`, `AGENT_END`, `LLM_REQUEST`, `LLM_RESPONSE`, `TOOL_START`, `TOOL_END`, `ERROR`, `RETRY` |
| `run.ToolCall(ctx, ToolCall{Name, Input, Output, Err})` | `run.Tool(ctx, name, func(ctx) error)`; arguments and results are not accepted |
| `LLMCall{SystemPrompt, Messages, Response, ...}` | those fields are gone; use `Provider`, `Model`, `Operation`, `Start`, `Duration`, `TokensIn`, `TokensOut`, `StopReason`, `ToolsAvailable`, `ToolCallsRequested`, `Err` |
| `run.End(ctx, status, errorMessage)` | `run.End(status, err)`; the message is never read |
| `Options.OnError` | `Options.Debug` |
| `Trace` recorded `err.Error()` | `Trace` records the error's category and type only |
| runs created by `POST /api/v1/runs` | one `POST /api/v1/telemetry/batch` per flush |

Dashboards built on the old fields (prompts, responses, tool inputs and outputs) have no 0.3 equivalent.

## Tests

    go vet ./... && go test -race ./...
    python3 ../schemas/conformance/run.py go     # cross-language conformance scenario

The tests plant canary strings in prompts, responses, tool arguments and results, error messages, panic values
and names, and fail if any appears in the bytes sent to a local server or in anything written to the debug
log. They also validate every event against `schemas/telemetry-v1.schema.json` and fail if the SDK's
patterns, lists or bounds drift from it.
