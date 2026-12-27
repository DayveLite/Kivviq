# Kivviq SDK Quick Start

Get started with Kivviq in a few minutes.

Kivviq provides execution observability for AI agents, helping developers understand what happens during agent execution.

## Prerequisites

- Python 3.9+
- A Kivviq API key

## 1. Install the SDK

Install the Python SDK:

```bash
pip install kivviq
```

For automatic OpenAI instrumentation:

```bash
pip install "kivviq[openai]"
```

## 2. Configure your API key

Set your API key as an environment variable.

**macOS / Linux:**

```bash
export KIVVIQ_API_KEY=your_api_key
```

**Windows PowerShell:**

```powershell
$env:KIVVIQ_API_KEY="your_api_key"
```

The SDK automatically uses Kivviq's hosted backend:

`https://kivviq.ethiodeploy.app`

No local backend or dashboard installation is required.

## 3. Trace your first agent

Create a Python file named `my_agent.py`:

```python
from kivviq import Kivviq

kivviq = Kivviq()

@kivviq.trace
def my_agent():
    return "Hello from my AI agent!"

result = my_agent()

print(result)

kivviq.close()
```

Run it:

```bash
python my_agent.py
```

## 4. Instrument OpenAI calls

Install the OpenAI integration:

```bash
pip install "kivviq[openai]"
```

Example:

```python
from openai import OpenAI
from kivviq import Kivviq

client = OpenAI()
kivviq = Kivviq()

@kivviq.trace
def my_agent():
    response = client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {"role": "user", "content": "Explain AI agents briefly."}
        ]
    )

    return response.choices[0].message.content

print(my_agent())

kivviq.close()
```

OpenAI calls made inside the traced function are recorded automatically: the model name, how long the call took, token counts and any error. Your messages and the model's reply are never recorded.

## 5. Explore the SDK

Kivviq supports multiple integrations, including:

- OpenAI
- Anthropic
- Gemini
- Mistral
- Ollama
- Amazon Bedrock

Install the relevant integration using its optional dependency.

## Next Steps

- [SDK Reference](SDK.md) — Explore SDK configuration, tracing and events.
- [Release Guide](RELEASING.md) — Learn about SDK publishing and releases.

For other supported languages, explore the TypeScript, Go, Java and C# SDKs in this repository.