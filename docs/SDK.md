# Kivviq Python SDK Reference

The Kivviq Python SDK provides tools for tracing AI agent execution and recording activity, including model calls, tool calls, custom events, and errors.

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

The default backend is:

`https://kivviq.ethiodeploy.app`

To use a custom backend, set `KIVVIQ_BACKEND_URL`:

```bash
export KIVVIQ_BACKEND_URL=https://your-backend.example.com
```

You can also pass `backend_url` when creating the client:

```python
kivviq = Kivviq(
    api_key="your_api_key",
    backend_url="https://your-backend.example.com"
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

The SDK records execution information and supported integration activity within the traced function.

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
run = kivviq.start_run(
    name="research_agent",
    metadata={"task": "market research"}
)
```

### Log Custom Events

```python
if run:
    run.log(
        "Research started",
        metadata={"source": "manual"}
    )
```

### End a Run

```python
if run:
    run.end(status="success")
```

For failed executions:

```python
if run:
    run.end(
        status="error",
        error_message="Research execution failed"
    )
```

## Event Types

The SDK supports the following event categories:

| Event Type | Description |
|---|---|
| `LLM_CALL` | Language model invocation |
| `TOOL_CALL` | Tool execution |
| `USER_INPUT` | User input or custom logged activity |
| `OUTPUT` | Agent output |
| `ERROR` | Error activity |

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
- Supported retryable requests have one retry.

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