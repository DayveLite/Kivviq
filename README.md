# Kivviq

**See what your AI agent did, without recording what was said.**

Kivviq records operational metadata only: runs, spans, model and tool names, durations, token counts, statuses and error categories. It never records prompts, user tasks, model responses, tool arguments or tool results, and no setting changes that.

## Supported SDKs

| Language | Status | Installation |
|---|---|---|
| Python | Available (0.3.0, once released) | `pip install kivviq` |
| TypeScript | Coming soon | not yet published |
| Go | Coming soon | not yet published |
| C# | Coming soon | not yet published |
| Java | Coming soon | not yet published |

## Python Quick Start

### 1. Install

```bash
pip install kivviq
```

For automatic OpenAI instrumentation:

```bash
pip install "kivviq[openai]"
```

### 2. Configure

Set your Kivviq API key:

```bash
export KIVVIQ_API_KEY=your_api_key
```

On Windows PowerShell:

```powershell
$env:KIVVIQ_API_KEY="your_api_key"
```

The SDK uses the hosted Kivviq backend by default:

`https://kivviq.ethiodeploy.app`

### 3. Trace an agent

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

## Integrations

The Python SDK supports automatic instrumentation for:

- OpenAI
- Anthropic
- Google Gemini
- Mistral
- Ollama
- Amazon Bedrock

Optional provider dependencies can be installed using SDK extras.

## Documentation

- [Quick Start](docs/QUICKSTART.md)
- [Python SDK Reference](docs/SDK.md)
- [SDK Release Guide](docs/RELEASING.md)

## Repository Structure

```text
Kivviq/
├── .github/
│   └── workflows/
├── docs/
├── sdk/
├── sdk-dotnet/
├── sdk-go/
├── sdk-java/
└── sdk-typescript/
```

## Contributing

Contributions, bug reports, and SDK improvements are welcome.

Please open an issue or submit a pull request.

## License

Kivviq is released under the MIT License. See [LICENSE](LICENSE).