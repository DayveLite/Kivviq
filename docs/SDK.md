# SDK Reference

Complete reference for the Kivviq Python SDK.

---

## Installation

```bash
pip install kivviq
```

With OpenAI support:

```bash
pip install "kivviq[openai]"
```

---

## Configuration

### Option 1: Explicit initialization (recommended)

```python
from kivviq import Kivviq

kivviq = Kivviq(
    api_key="kvq_your_key_here",
    backend_url="http://localhost:8000"  # optional
)
```

### Option 2: Environment variables

```bash
export KIVVIQ_API_KEY=kvq_your_key_here
export KIVVIQ_BACKEND_URL=http://localhost:8000
```

```python
from kivviq import trace

@trace
def my_agent():
    ...
```

### Configuration options

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `api_key` | str | `KIVVIQ_API_KEY` env var | Required. Your Kivviq API key. |
| `backend_url` | str | `http://localhost:8000` | Kivviq backend URL. |

---

## `@trace` Decorator

The simplest way to use Kivviq.

```python
from kivviq import Kivviq

kivviq = Kivviq(api_key="kvq_xxx")

@kivviq.trace
def my_agent(question: str) -> str:
    # Your agent code here
    return "answer"

my_agent("What is 2 + 2?")
```

What happens automatically:
- A run is created in the backend when the function starts
- All OpenAI calls inside the function are captured
- Run ends with `success` when the function returns
- Run ends with `error` if the function raises an exception
- Exceptions are always re-raised (never swallowed)

### Standalone `@trace`

Works without explicit initialization if `KIVVIQ_API_KEY` is set:

```python
from kivviq import trace

@trace
def my_agent():
    ...
```

---

## Manual Run Management

For more control over what gets logged.

```python
from kivviq import Kivviq

kivviq = Kivviq(api_key="kvq_xxx")

# Start a run
run = kivviq.start_run(
    name="my-agent",
    metadata={
        "environment": "production",
        "model": "gpt-4",
        "agent_version": "1.0.0"
    }
)

# Log events
run._log_event(
    event_type="USER_INPUT",
    name="user_question",
    payload={"message": "What is the capital of France?"}
)

run._log_event(
    event_type="LLM_CALL",
    name="openai_gpt4",
    payload={
        "model": "gpt-4",
        "tokens_in": 25,
        "tokens_out": 10,
        "duration_ms": 1200,
        "response": "Paris"
    }
)

run._log_event(
    event_type="OUTPUT",
    name="agent_response",
    payload={"message": "The capital of France is Paris."}
)

# End the run
run.end(status="success")
```

---

## Event Types

| Type | When to use |
|------|-------------|
| `LLM_CALL` | An AI model was called |
| `TOOL_CALL` | An external tool or function was called |
| `USER_INPUT` | Input was received from a user |
| `OUTPUT` | Agent produced a final response |
| `ERROR` | Something went wrong |

---

## Payload Fields

The `payload` dict can contain any data. Common fields by event type:

### `LLM_CALL`

```python
{
    "model": "gpt-4",
    "tokens_in": 125,
    "tokens_out": 302,
    "tokens_total": 427,
    "duration_ms": 2300,
    "messages": [{"role": "user", "content": "..."}],
    "response": "..."
}
```

### `TOOL_CALL`

```python
{
    "tool": "search_flights",
    "input": {"origin": "NYC", "destination": "LA"},
    "output": {"flights": 3, "cheapest": "$245"},
    "duration_ms": 800
}
```

### `USER_INPUT`

```python
{
    "message": "Find the cheapest flight from NYC to LA"
}
```

### `OUTPUT`

```python
{
    "message": "The cheapest flight is United at $245."
}
```

### `ERROR`

```python
{
    "error_type": "TimeoutError",
    "message": "Tool timed out after 5s",
    "traceback": "..."
}
```

---

## OpenAI Auto-Instrumentation

When using `@trace`, OpenAI calls are captured automatically.

```python
from openai import OpenAI
from kivviq import Kivviq

kivviq = Kivviq(api_key="kvq_xxx")
client = OpenAI()

@kivviq.trace
def my_agent():
    # This call is automatically captured as a LLM_CALL event
    response = client.chat.completions.create(
        model="gpt-4",
        messages=[{"role": "user", "content": "Hello"}]
    )
    return response.choices[0].message.content
```

The following is captured automatically:
- Model name
- Token usage (in, out, total)
- Latency (ms)
- Input messages
- Response content

---

## Error Handling

### Backend unreachable

If the backend is down, your agent still runs normally.
Tracing is silently disabled.

```python
@kivviq.trace
def my_agent():
    # Even if backend is down, this runs normally
    return "result"
```

### Exceptions

Exceptions inside traced functions are always re-raised.
Kivviq never swallows errors.

```python
@kivviq.trace
def my_agent():
    raise ValueError("Something broke")

# ValueError is raised here as normal
# Run is marked as "error" in the dashboard
my_agent()
```

---

## Run Metadata

Pass metadata to provide context in the dashboard.

```python
run = kivviq.start_run(
    name="flight-finder",
    metadata={
        "environment": "production",
        "model": "gpt-4o-mini",
        "agent_version": "2.1.0",
        "python_version": "3.11",
        "user_id": "user_123"
    }
)
```

Metadata appears in the run detail view and can be
used for filtering in future versions.