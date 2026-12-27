# Kivviq Python SDK reference

This page covers the Python SDK. The TypeScript, Go, Java and C# SDKs send the same data and have their own READMEs: [TypeScript](../sdk-typescript/README.md), [Go](../sdk-go/README.md), [Java](../sdk-java/README.md), [C# / .NET](../sdk-dotnet/README.md). For all five side by side, see the [quick start](QUICKSTART.md).

The Kivviq Python SDK traces AI agent execution: model calls, tool calls, retries and errors.

**It records operational metadata only.** Prompts, user tasks, system prompts, model responses, tool arguments and tool results are never recorded, and there is no setting that enables it. See [What Is Recorded](#what-is-recorded).

## Installation

Install the base SDK:

```bash
pip install kivviq
```

Install optional integrations:

```bash
pip install "kivviq[openai]"
pip install "kivviq[anthropic]"
pip install "kivviq[gemini]"
pip install "kivviq[mistral]"
pip install "kivviq[ollama]"
pip install "kivviq[bedrock]"
```

To install all supported optional integrations:

```bash
pip install "kivviq[all]"
```

## Configuration

The SDK requires a Kivviq API key.

Set it using the `KIVVIQ_API_KEY` environment variable:

```bash
export KIVVIQ_API_KEY=your_api_key
```

On Windows PowerShell:

```powershell
$env:KIVVIQ_API_KEY="your_api_key"
```

You can also provide the API key directly:

```python
from kivviq import Kivviq

kivviq = Kivviq(api_key="your_api_key")
```

### Backend URL

By default the SDK sends to Kivviq's hosted backend. To use a different backend, set `KIVVIQ_BACKEND_URL`:

```bash
export KIVVIQ_BACKEND_URL=https://your-backend.example.com
```

You can also pass `backend_url` when creating the client:

```python
kivviq = Kivviq(
    api_key="your_api_key",
    backend_url="https://your-backend.example.com",
    environment="production",  # optional label; also KIVVIQ_ENVIRONMENT
)
```

The configuration priority is:

1. Explicit constructor argument.
2. Environment variable.
3. Default hosted backend URL.

## Automatic Tracing

Use the `@kivviq.trace` decorator to trace a function.

```python
from kivviq import Kivviq

kivviq = Kivviq()

@kivviq.trace
def my_agent():
    return "Agent execution completed"

result = my_agent()
print(result)

kivviq.close()
```

The SDK records timing, model and tool names, token counts and error categories for the traced function. It does not record the function's arguments or return value.

### Asynchronous Functions

The SDK also supports asynchronous functions.

```python
import asyncio
from kivviq import Kivviq

kivviq = Kivviq()

@kivviq.trace
async def my_agent():
    await asyncio.sleep(1)
    return "Async execution completed"

async def main():
    result = await my_agent()
    print(result)
    kivviq.close()

asyncio.run(main())
```

## Manual Tracing

You can create and manage runs manually.

### Start a Run

```python
run = kivviq.start_run("research_agent")
```

The name must be a plain label (letters, digits, `_ . : / -`, up to 64 characters). Starting a run does not contact the network, and it always returns a run.

### Record a Tool Call

```python
with run.tool("web_search"):
    results = search(query)
```

Or decorate the function:

```python
from kivviq import tool

@tool("web_search")
def search(query):
    ...
```

Only the tool's name, duration and success or failure are recorded. Exceptions are re-raised.

### Record a Model Call Yourself

Provider packages that Kivviq supports are recorded automatically. For anything else (a raw HTTP call, a custom model server), record the call yourself:

```python
import time

started_epoch, started_perf = time.time(), time.perf_counter()
reply = call_my_model(prompt)

run.record_llm_call(
    provider="other",
    model="my-model-v2",
    started_epoch=started_epoch,
    started_perf=started_perf,
    tokens_in=reply.prompt_tokens,
    tokens_out=reply.completion_tokens,
    error=None,  # or the exception, if the call failed
)
```

The method accepts only a model name, timing, token counts and a stop reason. It has no argument that could take the prompt or the reply.

### Record a Retry

```python
run.retry(attempt=2, error=exc, delay_ms=500)
```

### End a Run

```python
run.end(status="success")
```

For failed executions, pass the exception:

```python
run.end(status="error", error=exc)
```

Kivviq records the exception's category (for example `timeout` or `rate_limit`), its class name and an HTTP status code if it has one. The message is never read.

Events are held in memory and sent in one batch when the run ends.

## What Is Recorded

| Recorded | Never recorded |
|---|---|
| Start, end, duration, status | Prompts and user tasks |
| Agent, tool and model names | System prompts |
| Provider, token counts, stop reason | Model responses |
| Number of tools offered and requested | Tool arguments and results |
| Error category, class name, status code | Exception messages |
| Retry count and category | Function arguments and return values |

Names must be plain labels. A name that is not, or that looks like private data (an email address, a long number, a key), is replaced with `unknown`. Keep customer information out of names.

## Event Types

| Event Type | Description |
|---|---|
| `AGENT_START` | A run began (agent name, environment) |
| `AGENT_END` | A run ended (status, duration) |
| `LLM_REQUEST` | A model call began (provider, model, tools offered) |
| `LLM_RESPONSE` | A model call finished (status, duration, tokens, stop reason) |
| `TOOL_START` | A tool call began (tool name) |
| `TOOL_END` | A tool call finished (status, duration) |
| `ERROR` | An error occurred (category, class name, code) |
| `RETRY` | An operation was retried (attempt, category) |

The exact fields are defined in the [telemetry contract](TELEMETRY-CONTRACT.md).

## Upgrading from 0.2.0 or earlier

Version 0.3.0 removes everything that recorded content (0.1.0 and 0.2.0 both sent it): `run.log()`, the `metadata` argument, `error_message`, and the `LLM_CALL`, `TOOL_CALL`, `USER_INPUT` and `OUTPUT` event types. Old code keeps running; the removed calls send nothing. Pass the exception with `run.end(status="error", error=exc)` instead of an error message. Versions 0.2.0 and earlier send content, which the Kivviq backend no longer accepts, so please upgrade.

## Supported Integrations

The Python SDK provides automatic instrumentation for supported integrations:

- OpenAI
- Anthropic
- Google Gemini
- Mistral
- Ollama
- Amazon Bedrock

Install the corresponding optional dependency to enable an integration.

## Reliability and Error Handling

The SDK is designed to minimize interference with agent execution.

- If the backend is unavailable, your agent function can still execute.
- Exceptions from your agent function are re-raised.
- Instrumentation hooks are cleaned up after traced execution.
- Missing optional provider packages are skipped.
- HTTP requests use a five-second timeout.
- Events are sent in one batch when the run ends; a failed batch is retried once. Event ids make a repeat harmless.

## Closing the Client

Close the client when tracing is complete:

```python
kivviq.close()
```

## Public Exports

The package exposes:

| Export | Description |
|---|---|
| `Kivviq` | Main SDK client |
| `trace` | Standalone tracing decorator |
| `Run` | Run management |
| `EventType` | Event categories |
| `__version