# kivviq (TypeScript / Node)

See what your AI agent did, step by step: when each step ran, how long it took, which model and tools were
involved, how many tokens were used and what kind of error stopped it.

Kivviq records **metadata only**. It never records what your users typed, what a model said, what a tool received
or returned. That is enforced in this SDK before anything leaves your app, and it cannot be switched off.

    npm install kivviq

Node.js 18 or newer. The example below is an ES module, so top-level `await` works; in CommonJS, wrap it in an async function.

```ts
import { Kivviq, wrapAnthropic, tool } from "kivviq";
import Anthropic from "@anthropic-ai/sdk";

const kivviq = new Kivviq({ apiKey: process.env.KIVVIQ_API_KEY, environment: "production" });
const claude = wrapAnthropic(new Anthropic());

// A tool is recorded by name, duration and outcome. Its arguments and result are never seen.
const lookupOrder = tool("lookup_order", async (orderId: string) => {
  return { id: orderId, status: "shipped" };
});

const agent = kivviq.trace("support-agent", async (question: string) => {
  const reply = await claude.messages.create({
    model: "claude-sonnet-4-5",
    max_tokens: 512,
    messages: [{ role: "user", content: question }],
  });
  await lookupOrder("A1");
  return reply;
});

await agent("Where is order A1?");
await kivviq.flush();
```

`kivviq.trace(name, fn)` turns each call of `fn` into one run. It works for sync and async functions, always
re-throws your own errors, and runs your function normally if Kivviq is unreachable. For a **sync** function the run
is sent in the background, so call `await kivviq.flush()` before a short-lived process exits.

For any provider without a wrapper, call `run.recordLlmCall({ provider, model, startedAt, tokensIn, tokensOut })` on a run from `kivviq.startRun(name)`.

Wrappers: `wrapAnthropic`, `wrapOpenAI` (also DeepSeek, Mistral, Groq, Together, Fireworks, OpenRouter, xAI,
Perplexity, Ollama and Azure OpenAI, recognised by base URL), `wrapGemini` (`@google/genai`).
Streaming responses are not covered yet.

## Runs by hand

```ts
const run = kivviq.startRun("support-agent");          // synchronous, never touches the network

const hits = await run.withTool("search", () => search(query));   // sync or async functions

run.retry(2, lastError, 250);                           // attempt number, the error, delay in ms

try {
  /* ... */
  await run.end("success");
} catch (err) {
  await run.end("error", err);                          // category + class name only; the message is never read
  throw err;
}
```

`end()` takes `"success"`, `"error"` or `"cancelled"`, sends what is buffered and resolves to `true` if Kivviq
accepted every batch. It never rejects. Ending a run twice does nothing. Model calls made inside `withTool` (or
inside a `tool(...)` function) are recorded as children of that tool's span.

## What is recorded

| Event | Fields |
|---|---|
| `AGENT_START` | agent name, environment |
| `AGENT_END` | status, duration, error category |
| `LLM_REQUEST` | provider, model name, operation, number of tools offered |
| `LLM_RESPONSE` | status, duration, token counts, stop reason, number of tool calls requested, error category and code |
| `TOOL_START` / `TOOL_END` | tool name, status, duration, error category and code |
| `ERROR` | category, HTTP status or fixed provider code, exception class name, retryable |
| `RETRY` | attempt, reason category, delay |

Every event also carries ids, a timestamp, `sdk_name` (`typescript`) and `sdk_version`. The full contract is
`schemas/telemetry-v1.schema.json` and
the telemetry contract (`docs/TELEMETRY-CONTRACT.md` in the Kivviq repository).

## What is never recorded

Prompts, system prompts, model responses, tool arguments, tool results, retrieved documents, the arguments or
return value of a traced function, **exception messages, causes and stack traces**, and any free-form metadata.
There is no event field that could hold them.

- Errors are reduced to a category (`timeout`, `rate_limit`, `auth`, `network`, `provider_error`, `validation`,
  `tool_error`, `unknown`), the exception's class name and an HTTP status or a code from a fixed list.
- Names (agent, tool, model) must be plain labels: letters, digits and `_ . : / -`, up to 64 characters. Anything
  else, or anything that looks like private data (an email, a long number, a key, a JWT, a UUID), is recorded as
  `unknown`. The SDK prints a one-time warning that names *what* was replaced, never the value.
- Names are still your choice. Do not put customer information in them: `acme_corp_renewal_bot` passes the checks.

## Failure behaviour

Telemetry never throws into your application. Batches are sent to `POST {backend}/api/v1/telemetry/batch`
(at most 100 events and under 64 KB per request); a network error, timeout, 429 or 5xx is retried once, and batches
are idempotent, so a repeat is harmless. If Kivviq is down, nothing happens to your agent. Failures are logged only
when `KIVVIQ_LOG=debug`, to stderr, and never include a value.

## Configuration

| Option | Environment variable | Default |
|---|---|---|
| `apiKey` | `KIVVIQ_API_KEY` | required |
| `backendUrl` | `KIVVIQ_BACKEND_URL` | Kivviq's hosted backend |
| `environment` | `KIVVIQ_ENVIRONMENT` | none |
| `timeoutMs` | | 5000 |
| `retryDelayMs` | | 500 |

Without any `Kivviq` instance, the standalone `trace(name, fn)` uses `KIVVIQ_API_KEY` if it is set and otherwise just
runs your function.

## Upgrading from 0.1.x

0.2 was the Python SDK. 0.3.0 moves TypeScript to the same metadata-only contract; it is a breaking release.

| 0.1.x | 0.3.0 |
|---|---|
| `await kivviq.startRun(name, metadata)` | `kivviq.startRun(name)`. Synchronous. `metadata` is gone. |
| `run.log(message, extra)` | Removed. Free text is no longer recorded. |
| `run.event(type, name, payload)` | Removed. Events are typed and built by the SDK. |
| `run.end("error", errorMessage)` | `await run.end("error", error)`. Pass the thrown value, not text. |
| `EventType` `LLM_CALL`, `TOOL_CALL`, `USER_INPUT`, `OUTPUT` | Replaced by the eight types above. |
| `onError` option | Removed. Nothing is reported to the application. |
| `buildLlmPayload`, message and response capture in wrappers | Removed. Wrappers read counts and names only. |
| `kivviq.trace(name, fn)` always returned a promise | Returns what `fn` returns (sync stays sync). |
| (none) | New: `run.withTool`, `run.retry`, `tool(name, fn)`, standalone `trace`, `kivviq.flush()`. |

Your dashboard will show tool names, durations, token counts and error categories. It will no longer show prompts,
responses, tool inputs or outputs or error messages. Old runs recorded by 0.1.x are not converted.

## Development

    npm test                      # with node_modules installed
    bash scripts/offline-test.sh  # without npm install: uses any TypeScript and @types/node on the machine
    bash conformance.sh           # cross-language scenario, prints JSON lines
    python3 ../schemas/conformance/run.py typescript

Tested against a local HTTP server and fake provider clients. Not yet run against the real provider SDKs.
