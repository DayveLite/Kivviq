# Kivviq SDK

Python SDK for Kivviq — execution observability for AI agents.

Kivviq helps developers see what happened inside their AI agents: which models and tools ran, how long each took, how many tokens were used, and where things failed.

**Kivviq records operational metadata only.** It never records prompts, user tasks, system prompts, model responses, tool arguments or tool results. This is enforced inside the SDK, before anything leaves your application, and again by the Kivviq backend. There is no setting that turns content capture on.

## Installation

Install the SDK:

```bash
pip install kivviq
```

Add the extra for the model provider you use, and its calls are recorded automatically (timing, model name, token counts and errors only):

```bash
pip install "kivviq[openai]"      # also DeepSeek, Groq, Together, ... via base_url
pip install "kivviq[anthropic]"
pip install "kivviq[gemini]"
pip install "kivviq[mistral]"
pip install "kivviq[ollama]"
pip install "kivviq[bedrock]"
pip install "kivviq[langchain]"   # adds tool calls from LangChain agents
pip install "kivviq[all]"
```

Kivviq also has SDKs for TypeScript, Go, Java and C#. They send the same data in the same format, so a trace looks the same whichever language your agent is written in. See the Kivviq repository README for all five.

## Quick Start

```python
from kivviq import Kivviq

# Initialize Kivviq (reads KIVVIQ_API_KEY when api_key is not given)
kivviq = Kivviq(api_key="YOUR_KIVVIQ_API_KEY", environment="production")

# Trace your agent
@kivviq.trace
def my_agent():
    # Your agent logic goes here
    return "Hello from my AI agent!"

# Execute your agent
result = my_agent()

print(result)

# Close the SDK connection
kivviq.close()
```

Replace `YOUR_KIVVIQ_API_KEY` with your actual API key.

## Configuration

Kivviq supports the following configuration options:

| Parameter | Description | Default |
|---|---|---|
| `api_key` | Your Kivviq API key | `KIVVIQ_API_KEY` environment variable |
| `backend_url` | Kivviq backend address. Only needed to point at a different backend. | `KIVVIQ_BACKEND_URL`, otherwise Kivviq's hosted backend |
| `environment` | A plain label such as `production` | `KIVVIQ_ENVIRONMENT`, otherwise none |

You can also configure these using environment variables:

```env
KIVVIQ_API_KEY=your_api_key
KIVVIQ_ENVIRONMENT=production
# KIVVIQ_BACKEND_URL=https://your-backend.example.com   (only to use a different backend)
```

The SDK automatically loads environment variables from a `.env` file when available.

## What Is Recorded

Only approved operational metadata:

- Run start and end times, duration and status (success, error or cancelled)
- Agent name and environment (plain labels you choose)
- For each model call: provider, model name, duration, input, output and total token counts, stop reason, how many tools were offered and requested
- For each tool call: the tool's name, duration and whether it failed
- For each error: a category (such as `timeout` or `rate_limit`), the exception's class name and a status code
- Retries, with their count and category

## What Is Never Recorded

- User prompts and tasks, system prompts, and model responses
- Tool arguments and tool results
- Your function's arguments and return value
- The text of any exception message
- Anything you pass as free text

Agent, tool and model names must be plain labels (letters, digits, `_ . : / -`, up to 64 characters). A name that is not, or that looks like private data (an email address, a long number, a key), is replaced with `unknown`. Keep customer information out of names.

## Recording Tool Calls

Tool calls from LangChain agents are recorded with `KivviqCallbackHandler`. For your own functions, use `@tool`:

```python
from kivviq import tool

@tool("web_search")
def search(query):
    ...
```

Only the tool's name, how long it took and whether it failed are recorded. What goes in and what comes out is never seen.

## Events

```python
from kivviq import EventType

EventType.AGENT_START
EventType.AGENT_END
EventType.LLM_REQUEST
EventType.LLM_RESPONSE
EventType.TOOL_START
EventType.TOOL_END
EventType.ERROR
EventType.RETRY
```

Each event has a fixed set of fields, described in the telemetry contract (`docs/TELEMETRY-CONTRACT.md` in the Kivviq repository).

## Upgrading from 0.2.0 or earlier

Version 0.3.0 removes everything that recorded content.

| Before | Now |
|---|---|
| `run.log("text", metadata={...})` | Removed. Does nothing and logs one warning. |
| `kivviq.start_run(name, metadata={...})` | `metadata` is ignored. Use `Kivviq(environment="production")` for the environment. |
| `run.end(status="error", error_message="...")` | `run.end(status="error", error=exc)`. `error_message` is ignored. |
| `LLM_CALL`, `TOOL_CALL`, `USER_INPUT`, `OUTPUT` events | `LLM_REQUEST`, `LLM_RESPONSE`, `TOOL_START`, `TOOL_END`, `ERROR`, `RETRY` |

Old code keeps running after the upgrade. The removed calls simply no longer send anything. Please upgrade: versions 0.2.0 and earlier send content, and the Kivviq backend no longer accepts it.

## Reliability

- Your agent continues running if the Kivviq backend is unreachable.
- Exceptions from your agent are re-raised rather than swallowed.
- Events are buffered and sent in one batch when the run ends. Starting a run never waits on the network.
- A failed batch is retried once. Every event has a unique id, so a repeat is harmless.
- Instrumentation hooks are cleaned up after execution.

## Recording a model call yourself

Calls made through a supported provider package are recorded automatically. For anything else (a raw HTTP call, a custom model server), use `run.record_llm_call`. It accepts only a model name, timing, token counts and a stop reason. See the SDK reference for an example.

## Full Documentation

See the [instructions page](https://kivviq.vercel.app/instructions) for the complete reference.