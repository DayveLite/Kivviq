# kivviq (Go)

    go get github.com/DayveLite/Kivviq/sdk-go@latest

```go
c, _ := kivviq.New(kivviq.Options{}) // reads KIVVIQ_API_KEY, KIVVIQ_BACKEND_URL

err := c.Trace(ctx, "support-agent", func(ctx context.Context, run *kivviq.Run) error {
    // ...call your model, then record it:
    run.LLMCall(ctx, kivviq.LLMCall{Provider: "anthropic", Model: "claude-sonnet-4-5", Response: text})
    return nil
})
```

Go has no safe way to auto-patch provider clients, so model calls are recorded explicitly
with `run.LLMCall`. Telemetry failures never affect your program; set `Options.OnError` to see them.
