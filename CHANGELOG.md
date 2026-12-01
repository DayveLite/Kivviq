# Changelog

All notable changes to Kivviq are documented here.

---

## [0.2.0] — 2026-11-30

### SDK
- Model call capture for Anthropic, Google Gemini, Mistral, Ollama and Amazon Bedrock,
  in one shared format. New extras: `anthropic`, `gemini`, `mistral`, `ollama`, `bedrock`,
  `langchain`, `all`.
- OpenAI-compatible services (DeepSeek, Groq, Together, Fireworks, OpenRouter, xAI,
  Perplexity, Azure OpenAI, Ollama) are labelled by their base URL.
- LangChain callback handler that records tool calls.
- `@trace` now works on `async def` functions.
- SDKs for TypeScript, Go, Java and C#.

### Dashboard
- Private signups page for administrators.

---

## [0.1.0] — 2026-06-14

### First release — Kivviq V1

This is the first release of Kivviq. It answers one question:

> What happened inside my AI agent?

### What's included

#### SDK (`pip install kivviq`)
- `Kivviq` class with `api_key` and `backend_url` configuration
- `@trace` decorator — automatically traces any Python function
- `start_run()` — manually start a run
- `run.end()` — manually end a run
- `run._log_event()` — log any event inside a run
- OpenAI auto-instrumentation — automatically captures all
  `client.chat.completions.create()` calls

#### Backend API (FastAPI)
- `POST /api/v1/runs` — create a run
- `GET /api/v1/runs` — list all runs (scoped to API key)
- `GET /api/v1/runs/{run_id}` — get a run with full timeline
- `POST /api/v1/runs/{run_id}/events` — log an event
- `PATCH /api/v1/runs/{run_id}` — end a run

#### Dashboard (Next.js)
- Runs list — see all agent runs
- Run timeline — see every step of an agent run
- Event cards — LLM calls, tool calls, user input, output, errors
- Status badges — running, success, error
- Auto-polling — new runs appear automatically

#### Event Types
- `LLM_CALL` — language model was called
- `TOOL_CALL` — external tool was invoked
- `USER_INPUT` — input from the user
- `OUTPUT` — agent produced a final response
- `ERROR` — something went wrong

### What's not included (coming in V2+)
- AI explanations ("why did it fail?")
- Failure clustering
- Cost analytics
- TypeScript SDK
- LangChain integration
- CrewAI integration
- Multi-user support
- Organizations