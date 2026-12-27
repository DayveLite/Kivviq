# Changelog

All notable changes to the Kivviq SDKs are documented here.

## [0.3.0] — December 2026

Released to PyPI, npm, the Go module proxy, NuGet and Maven Central.

### Privacy: Kivviq is now metadata-only (breaking, all SDKs)
Kivviq records operational metadata only. It never records prompts, user tasks, system prompts, model responses, tool arguments or tool results, and there is no setting that turns this on. The rules are enforced in the SDK, before anything leaves your application, and again by the backend. See [docs/TELEMETRY-CONTRACT.md](docs/TELEMETRY-CONTRACT.md).

All five SDKs now send the same eight typed events (`AGENT_START`, `AGENT_END`, `LLM_REQUEST`, `LLM_RESPONSE`, `TOOL_START`, `TOOL_END`, `ERROR`, `RETRY`) to `POST /api/v1/telemetry/batch`, and are tested against the same cross-language conformance scenario.

### Python SDK
- **Removed** `run.log()`, the `metadata` argument of `start_run()`, and `error_message` on `run.end()`. Old code keeps running; these calls now do nothing and log one warning.
- **Removed** the `LLM_CALL`, `TOOL_CALL`, `USER_INPUT` and `OUTPUT` events.
- **New events:** `AGENT_START`, `AGENT_END`, `LLM_REQUEST`, `LLM_RESPONSE`, `TOOL_START`, `TOOL_END`, `ERROR`, `RETRY`, each with a fixed set of fields.
- Errors are reduced to a category, the exception class name and a status code. The exception message is never read.
- Agent, tool and model names must be plain labels. Names that are not, or that look like private data, are replaced with `unknown`.
- All provider hooks (OpenAI and compatible services, Anthropic, Gemini, Mistral, Ollama, Bedrock) and the LangChain handler record model name, durations, token counts, stop reason and tool counts only.
- New `@tool` decorator and `run.tool()` context manager record a tool call's name, duration and status.
- New `run.retry()` records retries, and `run.record_llm_call()` records a model call made outside a supported provider.
- New `environment` option on `Kivviq()` (or `KIVVIQ_ENVIRONMENT`).
- Events are buffered and sent in one batch when the run ends. `start_run()` no longer contacts the network.
- Includes everything planned for 0.2.0 (more providers, async `@trace`, OpenAI-compatible service labels).

### TypeScript SDK
- **Removed** `run.log`, `run.event`, the `metadata` argument, error messages on `run.end`, the `onError` option, and message and response capture in the provider wrappers.
- `kivviq.startRun(name)` is now synchronous and never touches the network. `run.end("error", error)` takes the thrown value and keeps only its category and class name.
- **New:** `run.withTool`, `run.retry`, `tool(name, fn)`, standalone `trace`, `kivviq.flush()`. `kivviq.trace(name, fn)` now returns what `fn` returns (sync stays sync).
- Wrappers for Anthropic, OpenAI (and compatible services, recognised by base URL) and Gemini read names and counts only. Streaming responses are not covered yet.

### Go SDK
- **Removed** `run.Event`, `run.Log`, the content event constants, `ToolCall{Input, Output}`, and the `SystemPrompt`, `Messages` and `Response` fields of `LLMCall`. `Options.OnError` is now `Options.Debug`.
- `c.StartRun(ctx, name)` returns a context and a run, takes no metadata and never touches the network. `run.Tool(ctx, name, fn)` records a tool call; `run.LLMCall` records a model call; `run.Retry` records a retry. `run.End(status, err)` never reads the error message.
- Standard library only. Safe for concurrent use.

### Java SDK
- **Removed** the content event constants, `Run.event(...)`, the content overloads of `Run.llmCall` and `Run.end`, and `Builder.onError(...)`. Old code fails to compile on purpose.
- `run.llmCall(provider, model)` returns a builder that takes counts only; finish it with `finish()` or `fail(e)`. **New:** `run.tool`, `run.retry`, `Run.Status`, `Builder.environment(...)`.
- `startRun` no longer contacts the backend, and `run.runId()` is generated locally. No runtime dependencies.

### C# / .NET SDK
- **Removed** `LogAsync`, `EventAsync`, the content event constants and content parameters of `LlmCallAsync`, and `KivviqOptions.OnError` (now `Debug`, fixed text only).
- `StartRun(name)` takes no metadata and never touches the network. **New:** `Tool`, `ToolAsync`, `StartTool`, `RecordLlmCall(new LlmCall { ... })`, `Retry`, `End` and `EndAsync` (the exception message is never read).
- .NET 8, no dependencies beyond the base library.

### Upgrading
Versions before 0.3.0 send content, which the Kivviq backend no longer accepts. Please upgrade. Earlier packages have been yanked, deprecated or retracted where the registry allows it. Maven Central does not allow a release to be removed, so its 0.1.0 remains listed.

## [0.2.0] — Python only, yanked

Published to PyPI in December 2026 and later yanked, because it still recorded content. Its changes ship in 0.3.0.

### Prepared changes

### Python SDK
- Added automatic model-call capture for Anthropic, Google Gemini, Mistral, Ollama, and Amazon Bedrock.
- Added optional dependencies for provider integrations.
- Added provider identification for OpenAI-compatible services, including DeepSeek, Groq, Together, Fireworks, OpenRouter, xAI, Perplexity, Azure OpenAI, and Ollama.
- Added support for tracing asynchronous Python functions with `@trace`.

### Additional SDKs
- Introduced the TypeScript, Go, Java and C# SDKs in the repository. Their first releases (0.1.0 where a registry lists one) recorded content, and are superseded by 0.3.0.

## [0.1.0] — 2026-06-14

### Initial Python SDK Release
Introduced the Kivviq Python SDK for AI agent execution observability.

### Features
- `Kivviq` client with API key and backend URL configuration.
- `@trace` decorator for automatic function execution tracing.
- `start_run()` for manually creating agent runs.
- `run.log()` for recording custom events.
- `run.end()` for completing runs with success or error status.
- OpenAI automatic instrumentation.
- Execution event categorization.

### Event Types
- `LLM_CALL` — Language model invocation.
- `TOOL_CALL` — External tool invocation.
- `USER_INPUT` — User input or custom logged activity.
- `OUTPUT` — Agent output.
- `ERROR` — Error activity.

For installation and usage instructions, see the [Python SDK Reference](docs/SDK.md).