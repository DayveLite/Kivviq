# Kivviq

**Execution observability for AI agents.**

Kivviq helps developers understand what happens during AI agent execution through traces, model calls, tool calls, events, and errors.

Kivviq provides SDKs for multiple programming languages, allowing developers to instrument their agents without building observability infrastructure themselves.

## Supported SDKs

| Language | Installation |
|---|---|
| Python | `pip install kivviq` |
| TypeScript | `npm install kivviq` |
| Go | `go get github.com/DayveLite/Kivviq/sdk-go` |
| C# | `dotnet add package Kivviq` |
| Java | `io.github.dayvelite:kivviq` |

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