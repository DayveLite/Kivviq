# Kivviq (C# / .NET 8)

Not published to NuGet yet. Build from source: `dotnet build sdk-dotnet/Kivviq`.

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

**Status:** written but not compiled or run by its author (no .NET SDK was available).
The GitHub Actions workflow in `.github/workflows/sdks.yml` builds and tests it on every push:
check that job is green before relying on this SDK.
