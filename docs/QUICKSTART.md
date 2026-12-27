# Kivviq quick start

Get your first trace in a few minutes, in any of the five languages.

Kivviq records how your AI agent ran (which steps, how long, how many tokens, where it failed) without recording what was said. See the [telemetry contract](TELEMETRY-CONTRACT.md).

## Prerequisites

| Language | You need |
|---|---|
| Python | Python 3.9 or newer |
| TypeScript | Node.js 18 or newer |
| Go | Go 1.21 or newer |
| Java | Java 17 or newer |
| C# / .NET | .NET 8 or newer |

You also need a Kivviq API key. Create an account in the dashboard, open **API Keys** and create one. It is shown once.

## 1. Set your API key

Every SDK reads `KIVVIQ_API_KEY`.

**macOS / Linux:**

```bash
export KIVVIQ_API_KEY=your_api_key
```

**Windows PowerShell:**

```powershell
$env:KIVVIQ_API_KEY="your_api_key"
```

No local backend or dashboard installation is needed. The SDKs send to Kivviq's hosted backend by default. To use another backend, set `KIVVIQ_BACKEND_URL`.

Optionally label where the agent runs with `KIVVIQ_ENVIRONMENT` (for example `production`).

## 2. Install and trace your first agent

### Python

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

### TypeScript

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

### Go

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

### Java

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

### C# / .NET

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

Run it. Nothing is printed by Kivviq itself. Open **Runs** in your dashboard to see the run.

## 3. Python: record a real model call

With a provider extra installed, calls made inside a traced function are recorded automatically.

```bash
pip install "kivviq[openai]"
```

```python
from openai import OpenAI
from kivviq import Kivviq

client = OpenAI()
kivviq = Kivviq()

@kivviq.trace
def my_agent():
    response = client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[{"role": "user", "content": "Explain AI agents briefly."}],
    )
    return response.choices[0].message.content

print(my_agent())
kivviq.close()
```

Only the model name, how long the call took, token counts and any error are recorded. Your messages and the model's reply never are.

## 4. Check you are on 0.3.0 or later

Earlier versions record content that Kivviq no longer accepts.

| Language | Check |
|---|---|
| Python | `pip show kivviq` |
| TypeScript | `npm ls kivviq` |
| Go | `go list -m github.com/DayveLite/Kivviq/sdk-go` |
| Java | `mvn dependency:list -DincludeArtifactIds=kivviq` |
| C# / .NET | `dotnet list package` |

## Next steps

- [Python SDK reference](SDK.md)
- Each other SDK's README: [TypeScript](../sdk-typescript/README.md), [Go](../sdk-go/README.md), [Java](../sdk-java/README.md), [C# / .NET](../sdk-dotnet/README.md)
- [Release guide](RELEASING.md)
