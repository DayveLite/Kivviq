# kivviq (Java 17+)

See what your AI agent did, step by step, without Kivviq ever seeing what it said. Zero runtime dependencies (JDK only).

```xml
<dependency>
  <groupId>io.github.dayvelite</groupId>
  <artifactId>kivviq</artifactId>
  <version>0.3.0</version>
</dependency>
```

```java
import dev.kivviq.Kivviq;
import dev.kivviq.Run;

// in a method that declares `throws Exception` (trace rethrows your checked exceptions)
Kivviq k = Kivviq.builder()
        .apiKey(System.getenv("KIVVIQ_API_KEY"))   // or Kivviq.fromEnv()
        .environment("production")
        .build();

String answer = k.trace("support-agent", () -> {
    Run run = Kivviq.currentRun();

    // a tool call: its name, duration and whether it threw
    String docs = run.tool("web_search", () -> search(query));

    // a model call: provider, model name, counts and stop reason. Never the text.
    // Create it BEFORE calling the model: its duration runs from here to finish().
    Run.LlmCall call = run.llmCall("anthropic", "claude-sonnet-5-5");
    Reply reply = callYourModel(docs);                  // your code; Kivviq never sees the prompt or the reply
    call.tokensIn(reply.inputTokens()).tokensOut(reply.outputTokens())
        .stopReason(reply.stopReason()).finish();       // or .fail(exception)

    return reply.text();
});
```

`trace` starts a run, ends it as `success`, `error` (the exception is rethrown untouched) or `cancelled`
(interruption or `CancellationException`), and sends the events. You can also drive a run yourself:
`k.startRun(name)`, `run.tool(...)`, `run.llmCall(...)`, `run.retry(attempt, cause, delayMs)`,
`run.end(Run.Status.ERROR, exception)`. `Run` is `AutoCloseable`; `close()` ends a run that is still open as
`success`, so call `end(ERROR, e)` yourself in a catch block or just use `trace`.

Java has no safe way to patch provider clients, so model calls are recorded explicitly. A model call made
on the same thread inside `run.tool(...)` is nested under that tool; work on other threads hangs under the run.

## What is recorded

Operational metadata only, as typed events (`AGENT_START`, `AGENT_END`, `LLM_REQUEST`, `LLM_RESPONSE`,
`TOOL_START`, `TOOL_END`, `ERROR`, `RETRY`):

- timestamps and durations;
- agent, tool and model names, and the provider (from a fixed list);
- token counts, stop reason (from a fixed list), number of tools offered and tool calls requested;
- for failures: a category (`timeout`, `rate_limit`, `auth`, `network`, `provider_error`, `validation`,
  `tool_error`, `internal`, `unknown`), the exception's simple class name, and an HTTP status or a provider
  code from a fixed list;
- retry attempt number, reason category and delay.

The full contract is the telemetry contract (`docs/TELEMETRY-CONTRACT.md` in the Kivviq repository) and
`schemas/telemetry-v1.schema.json`.

## What is never recorded

Prompts, system prompts, model responses, tool arguments, tool results, retrieved documents, exception
messages, causes and stack traces, or any other payload. There is no setting that turns this on, and no
public method accepts free text or a map for recording. The SDK never calls `getMessage()`,
`getLocalizedMessage()`, `toString()`, `getCause()` or `getStackTrace()` on your exceptions.

Names must be plain labels (`[A-Za-z0-9][A-Za-z0-9_.:/-]{0,63}`) and must not look like private data (emails,
10+ digit numbers, JWTs, API keys, UUIDs, 32+ letters/digits in a row). A name that fails is recorded as
`unknown` and one warning is logged (java.util.logging, logger `kivviq`) that never shows the rejected value.
Names are still chosen by you: do not put customer information in agent, tool or model names.

## Delivery

Events are buffered and sent to `POST {backend}/api/v1/telemetry/batch` when the run ends or 50 events are
waiting, in batches of at most 100 events and under 64 KB. `startRun` never touches the network. A failed
send is retried once (network error, 429 or 5xx; batches are idempotent) and then dropped. Telemetry never
throws into your code. Sending happens on the calling thread, bounded by `.timeout(...)` (default 5 s).

## Upgrading from 0.1.x

0.1.x sent content that the Kivviq backend no longer accepts. Please upgrade.

- Removed: `Kivviq.USER_INPUT`, `OUTPUT`, `LLM_CALL`, `TOOL_CALL`, `ERROR` constants; `Run.event(...)`,
  `Run.llmCall(provider, model, text, ..., messages, ...)`, and `Run.end(String status, String errorMessage)`;
  `Builder.onError(...)`. Old code fails to compile, on purpose.
- `run.llmCall(provider, model)` now returns a builder that takes counts only; finish it with `finish()` or `fail(e)`.
- New: `run.tool(name, body)`, `run.retry(...)`, `Run.Status`, `Builder.environment(...)` (or `KIVVIQ_ENVIRONMENT`).
- `startRun` no longer contacts the backend, and `run.runId()` is generated locally.
- Telemetry failures are logged (class name or HTTP status only) instead of passed to `onError`.
