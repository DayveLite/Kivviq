# Changelog

All notable changes to the Kivviq SDKs are documented here.

## [0.3.0] — Unreleased

### Privacy: Kivviq is now metadata-only (breaking)
Kivviq records operational metadata only. It never records prompts, user tasks, system prompts, model responses, tool arguments or tool results, and there is no setting that turns this on. The rules are enforced in the SDK, before anything leaves your application, and again by the backend. See [docs/TELEMETRY-CONTRACT.md](docs/TELEMETRY-CONTRACT.md).

### Python SDK
- **Removed** `run.log()`, the `metadata` argument of `start_run()`, and `error_message` on `run.end()`. Old code keeps running; these calls now do nothing and log one warning.
- **Removed** the `LLM_CALL`, `TOOL_CALL`, `USER_INPUT` and `OUTPUT` events.
- **New events:** `AGENT_START`, `AGENT_END`, `LLM_REQUEST`, `LLM_RESPONSE`, `TOOL_START`, `TOOL_END`, `ERROR`, `RETRY`, each with a fixed set of fields.
- Errors are reduced to a category, the exception class name and a status code. The exception message is never read.
- Agent, tool and model names must be plain labels. Names that are not, or that look like private data, are replaced with `unknown`.
- All provider hooks (OpenAI and compatible services, Anthropic, Gemini, Mistral, Ollama, Bedrock) and the LangChain handler record model name, durations, token counts, stop reason and tool counts only.
- New `@tool` decorator and `run.tool()` context manager record a tool call's name, duration and status.
- New `run.retry()` records retries.
- New `environment` option on `Kivviq()` (or `KIVVIQ_ENVIRONMENT`).
- Events are buffered and sent in one batch when the run ends. `start_run()` no longer contacts the network.
- Includes everything planned for 0.2.0 (more providers, async `@trace`, OpenAI-compatible service labels).

### Upgrading
Versions 0.2.0 and earlier send content, which the Kivviq backend no longer accepts. Please upgrade.

## [0.2.0] — never released

Prepared but not published. Its changes ship in 0.3.0.

### Prepared changes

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