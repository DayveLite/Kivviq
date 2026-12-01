# Kivviq (C# / .NET 8)

    dotnet add package Kivviq

```csharp
var kivviq = new KivviqClient(); // reads KIVVIQ_API_KEY and KIVVIQ_BACKEND_URL

var answer = await kivviq.TraceAsync("support-agent", async run =>
{
    // ...call your model, then record it:
    await run.LlmCallAsync("anthropic", "claude-sonnet-4-5", text, tokensIn, tokensOut, ms);
    return text;
});
```

.NET has no safe way to auto-patch provider clients, so model calls are recorded explicitly.
Telemetry failures never affect your program; set `OnError` to see them.

Built and tested on every push by the GitHub Actions workflow in the repository.
