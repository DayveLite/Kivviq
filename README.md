# Kivviq

**See what your AI agent did, without recording what was said.**

Kivviq records operational metadata only: runs, spans, model and tool names, durations, token counts, statuses and error categories. It never records prompts, user tasks, model responses, tool arguments or tool results, and no setting changes that. See the [telemetry contract](docs/TELEMETRY-CONTRACT.md).

## SDKs

All five SDKs are at version 0.3.0 and send the same data in the same format, so a trace looks the same whichever language your agent is written in.

| Language | Install | Published on | Needs | Model calls |
|---|---|---|---|---|
| [Python](sdk/README.md) | `pip install kivviq` | PyPI | Python 3.9+ | Recorded automatically (OpenAI and compatible, Anthropic, Gemini, Mistral, Ollama, Bedrock) |
| [TypeScript](sdk-typescript/README.md) | `npm install kivviq` | npm | Node.js 18+ | Wrap your client: `wrapAnthropic`, `wrapOpenAI`, `wrapGemini` |
| [Go](sdk-go/README.md) | `go get github.com/DayveLite/Kivviq/sdk-go@latest` | Go module proxy | Go 1.21+ | You record each call with `run.LLMCall` |
| [Java](sdk-java/README.md) | `io.github.dayvelite:kivviq:0.3.0` | Maven Central | Java 17+ | You record each call with `run.llmCall` |
| [C# / .NET](sdk-dotnet/README.md) | `dotnet add package Kivviq` | NuGet | .NET 8+ | You record each call with `run.RecordLlmCall` |

Go, Java and .NET have no safe way to patch provider clients, so they work with any provider and you make one call per model request. Only names, timing and counts can be passed. There is no argument that could take a prompt or a reply.

## Quick start

### 1. Get an API key

Create an account in the Kivviq dashboard, open **API Keys** and create a key. It is shown once. Keep it in an environment variable, never in your code. Every SDK reads `KIVVIQ_API_KEY`.

```bash
# macOS and Linux
export KIVVIQ_API_KEY=your_api_key
```

```powershell
# Windows PowerShell
$env:KIVVIQ_API_KEY="your_api_key"
```

### 2. Install and trace an agent

Pick your language. Each sample records one tool call and one model call inside a traced run.

#### Python

```bash
pip install kivviq
```

`agent.py`:

```python
from kivviq import Kivviq, tool

kivviq = Kivviq(environment="production")  # reads KIVVIQ_API_KEY

@tool("lookup_order")
def lookup_order(order_id):
    ...  # only the name, duration and outcome are recorded

@kivviq.trace
def support_agent(question):
    # Model calls from supported providers are recorded automatically.
    lookup_order("A1")
    ...

support_agent("...")
kivviq.close()
```

Install an extra for your provider (for example `pip install "kivviq[openai]"`) and its model calls are recorded automatically. More in [sdk/README.md](sdk/README.md).

#### TypeScript

```bash
npm install kivviq
```

`agent.ts` (an ES module, so top-level await works):

```typescript
import { Kivviq, tool, wrapAnthropic } from "kivviq";
import Anthropic from "@anthropic-ai/sdk";

const kivviq = new Kivviq({ apiKey: process.env.KIVVIQ_API_KEY, environment: "production" });
const claude = wrapAnthropic(new Anthropic());

// Only the name, duration and outcome are recorded. Arguments and results are never seen.
const lookupOrder = tool("lookup_order", async (orderId: string) => {
  return { id: orderId, status: "shipped" };
});

const supportAgent = kivviq.trace("support-agent", async (question: string) => {
  const reply = await claude.messages.create({
    model: "claude-sonnet-4-5",
    max_tokens: 512,
    messages: [{ role: "user", content: question }],
  });
  await lookupOrder("A1");
  return reply;
});

await supportAgent("...");
await kivviq.flush();
```

`wrapAnthropic`, `wrapOpenAI` and `wrapGemini` record model calls. Streaming responses are not covered yet. Other providers: `run.recordLlmCall`. More in [sdk-typescript/README.md](sdk-typescript/README.md).

#### Go

```bash
go get github.com/DayveLite/Kivviq/sdk-go@latest
```

`main.go`:

```go
package main

import (
	"context"
	"log"
	"time"

	kivviq "github.com/DayveLite/Kivviq/sdk-go"
)

func main() {
	c, err := kivviq.New(kivviq.Options{}) // reads KIVVIQ_API_KEY, KIVVIQ_ENVIRONMENT
	if err != nil {
		log.Fatal(err) // no API key was found
	}
	defer c.Close()

	err = c.Trace(context.Background(), "support-agent", func(ctx context.Context, run *kivviq.Run) error {
		// A tool call: only its name, duration and outcome are recorded.
		if err := run.Tool(ctx, "lookup_order", func(ctx context.Context) error {
			return lookupOrder(ctx, "A1") // your code
		}); err != nil {
			return err
		}

		// A model call: names, timing and counts only.
		started := time.Now()
		reply, err := callYourModel(ctx) // your code; Kivviq never sees the prompt or the reply
		run.LLMCall(ctx, kivviq.LLMCall{
			Provider:   "anthropic",
			Model:      "claude-sonnet-5-5",
			Start:      started,
			Duration:   time.Since(started),
			TokensIn:   kivviq.Int(reply.InputTokens),
			TokensOut:  kivviq.Int(reply.OutputTokens),
			StopReason: reply.StopReason,
			Err:        err,
		})
		return err
	})
	if err != nil {
		log.Println("agent run failed:", err)
	}
}
```

`callYourModel` and `lookupOrder` stand for your own code. Go has no safe way to patch provider clients, so each model call is recorded with `run.LLMCall`. More in [sdk-go/README.md](sdk-go/README.md).

#### Java

```xml
<!-- Maven -->
<dependency>
  <groupId>io.github.dayvelite</groupId>
  <artifactId>kivviq</artifactId>
  <version>0.3.0</version>
</dependency>

// Gradle
implementation("io.github.dayvelite:kivviq:0.3.0")
```

`SupportAgent.java`:

```java
import dev.kivviq.Kivviq;
import dev.kivviq.Run;

public class SupportAgent {
    public static void main(String[] args) throws Exception {
        Kivviq kivviq = Kivviq.builder()
                .apiKey(System.getenv("KIVVIQ_API_KEY"))   // or Kivviq.fromEnv()
                .environment("production")
                .build();

        String answer = kivviq.trace("support-agent", () -> {
            Run run = Kivviq.currentRun();

            // A tool call: only its name, duration and outcome are recorded.
            String order = run.tool("lookup_order", () -> lookupOrder("A1"));   // your code

            // A model call: create it first so its duration is measured. Names and counts only.
            Run.LlmCall call = run.llmCall("anthropic", "claude-sonnet-5-5");
            Reply reply = callYourModel(order);   // your code; Kivviq never sees the prompt or the reply
            call.tokensIn(reply.inputTokens())
                .tokensOut(reply.outputTokens())
                .stopReason(reply.stopReason())
                .finish();                         // or .fail(exception)

            return reply.text();
        });
    }
}
```

`lookupOrder`, `callYourModel` and `Reply` stand for your own code. Create the model-call recorder *before* calling the model so its duration is measured. Java has no safe way to patch provider clients. More in [sdk-java/README.md](sdk-java/README.md).

#### C# / .NET

```bash
dotnet add package Kivviq
```

`Program.cs`:

```csharp
using Kivviq;

using var kivviq = new KivviqClient(); // reads KIVVIQ_API_KEY, KIVVIQ_ENVIRONMENT

var answer = await kivviq.TraceAsync("support-agent", async run =>
{
    // A tool call: only its name, duration and outcome are recorded.
    var order = await run.ToolAsync("lookup_order", () => LookupOrderAsync("A1")); // your code

    // A model call: names, timing and counts only.
    var started = DateTimeOffset.UtcNow;
    var reply = await CallYourModelAsync(order); // your code; Kivviq never sees the prompt or the reply
    run.RecordLlmCall(new LlmCall
    {
        Provider = "anthropic",
        Model = "claude-sonnet-5-5",
        Started = started,
        Duration = DateTimeOffset.UtcNow - started,
        TokensIn = reply.InputTokens,
        TokensOut = reply.OutputTokens,
        StopReason = reply.StopReason,
    });

    return reply.Text;
});
```

`LookupOrderAsync` and `CallYourModelAsync` stand for your own code. .NET has no safe way to patch provider clients, so each model call is recorded with `run.RecordLlmCall`. More in [sdk-dotnet/README.md](sdk-dotnet/README.md).

### 3. See the run

Open **Runs** in your dashboard. You get the timeline, the token counts, any error category, and a written explanation of what happened.

## What is recorded

Run, trace and span ids; agent, tool and model names; the provider; durations; token counts; stop reasons; error categories, the exception class name and an HTTP status; retries; the environment label.

## What is never recorded

Prompts, system prompts, model responses, tool arguments, tool results, retrieved documents, your function's arguments and return values, exception messages, stack traces and any free-form data. Content is never collected and then hidden: it is never collected. This is enforced inside each SDK before anything leaves your application, and again by the Kivviq backend.

Agent, tool and model names are labels you choose. Names that are not plain labels (letters, digits and `_ . : / -`, up to 64 characters) or that look like private data are recorded as `unknown`. Keep customer information out of names.

## Configuration

| Setting | Environment variable | Default |
|---|---|---|
| API key | `KIVVIQ_API_KEY` | required |
| Backend address | `KIVVIQ_BACKEND_URL` | Kivviq's hosted backend |
| Environment label | `KIVVIQ_ENVIRONMENT` | none |

Each SDK also accepts these as constructor options. See its README.

## Documentation

- [Quick start for every language](docs/QUICKSTART.md)
- [Python SDK reference](docs/SDK.md)
- [Telemetry contract](docs/TELEMETRY-CONTRACT.md)
- [Changelog](CHANGELOG.md)
- [SDK release guide](docs/RELEASING.md)

## Repository structure

```text
Kivviq/
├── .github/workflows/
├── docs/
├── schemas/            telemetry schema and cross-language conformance scenario
├── sdk/                Python
├── sdk-typescript/
├── sdk-go/
├── sdk-java/
└── sdk-dotnet/
```

## Contributing

Bug reports and pull requests are welcome. Please open an issue first for larger changes. Every SDK must keep passing its privacy tests and the cross-language conformance scenario (`python3 schemas/conformance/run.py`).

## License

Kivviq is released under the MIT License. See [LICENSE](LICENSE).
