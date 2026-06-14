# Kivviq SDK

Python SDK for Kivviq — execution observability for AI agents.

---

## Installation

```bash
pip install kivviq
```

With OpenAI auto-instrumentation:

```bash
pip install "kivviq[openai]"
```

---

## Quick Start

```python
from kivviq import Kivviq

# Initialize
kivviq = Kivviq(api_key="kvq_your_key_here")

# Trace any function
@kivviq.trace
def my_agent():
    # Your agent code
    response = openai_client.chat.completions.create(
        model="gpt-4",
        messages=[{"role": "user", "content": "Hello"}]
    )
    return response.choices[0].message.content

# Run it — Kivviq captures everything automatically
my_agent()
```

Open http://localhost:3000 to see the trace.

---

## Configuration

| Parameter | Description | Default |
|-----------|-------------|---------|
| `api_key` | Your Kivviq API key | `KIVVIQ_API_KEY` env var |
| `backend_url` | Kivviq backend URL | `http://localhost:8000` |

---

## What Gets Captured

- Run start and end times
- Run duration
- Final status (success or error)
- Error messages and types
- OpenAI calls (model, tokens, latency, response)
- Any events you log manually

---

## Event Types

```python
from kivviq.event import EventType

EventType.LLM_CALL    # Language model was called
EventType.TOOL_CALL   # External tool was invoked
EventType.USER_INPUT  # Input from user
EventType.OUTPUT      # Agent response
EventType.ERROR       # Something went wrong
```

---

## Safety Guarantees

- If the backend is unreachable, your agent still runs
- Exceptions are never swallowed — always re-raised
- SDK retries failed requests once before giving up
- Hooks are always cleaned up (even on exception)

---

## Full Documentation

See [docs/SDK.md](../docs/SDK.md) for complete reference.