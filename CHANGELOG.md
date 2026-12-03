# Changelog

All notable changes to the Kivviq SDKs are documented here.

## [0.2.0] — 2026-11-30

### Python SDK
- Added automatic model-call capture for Anthropic, Google Gemini, Mistral, Ollama, and Amazon Bedrock.
- Added optional dependencies for provider integrations.
- Added provider identification for OpenAI-compatible services, including DeepSeek, Groq, Together, Fireworks, OpenRouter, xAI, Perplexity, Azure OpenAI, and Ollama.
- Added support for tracing asynchronous Python functions with `@trace`.

### Additional SDKs
- Introduced the TypeScript SDK.
- Introduced the Go SDK.
- Introduced the Java SDK.
- Introduced the C# SDK.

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