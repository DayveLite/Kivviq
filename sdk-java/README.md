# kivviq (Java 17+)

Zero dependencies.

```xml
<dependency>
  <groupId>io.github.dayvelite</groupId>
  <artifactId>kivviq</artifactId>
  <version>0.1.0</version>
</dependency>
```

```java
Kivviq k = Kivviq.fromEnv(); // KIVVIQ_API_KEY, KIVVIQ_BACKEND_URL

String answer = k.trace("support-agent", () -> {
    Run run = Kivviq.currentRun();
    // ...call your model, then record it:
    run.llmCall("anthropic", "claude-sonnet-4-5", text, tokensIn, tokensOut, ms, messages, null);
    return text;
});
```
Java has no safe way to auto-patch provider clients, so model calls are recorded explicitly.
Telemetry failures never affect your program; pass `.onError(...)` to see them.
