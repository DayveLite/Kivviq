# Kivviq telemetry contract (schema version 1)

This document and [`schemas/telemetry-v1.schema.json`](../schemas/telemetry-v1.schema.json) define the **only** data an SDK may send to Kivviq. Every SDK and the backend are built against them.

## The rule

Kivviq records operational metadata only. It never records:

- user prompts or tasks
- system prompts
- model responses
- tool arguments or tool results
- retrieved documents or private agent context
- exception messages
- arbitrary customer payloads

This is permanent. There is no optional content mode, no paid tier and no dashboard setting that changes it.

The rule is enforced three times, independently:

1. **In the SDK**, before anything leaves the application. Events are built from typed constructors. No function accepts a free-form dictionary or free text.
2. **In the backend**, which validates every batch against this schema and refuses anything else.
3. **In the database**, where every column is typed and there is no column that holds client-controlled JSON.

Content is never collected and then hidden or redacted afterwards. It is never collected.

## Transport

```
POST /api/v1/telemetry/batch
Authorization: Bearer <kvq_ SDK key>
Content-Type: application/json

{ "schema_version": 1, "events": [ ...1 to 100 events... ] }
```

- A batch is rejected as a whole if any event is invalid. The response is `422` and never echoes the rejected values.
- Every event has a client-generated `event_id`. The backend ignores an event id it has already stored, so an SDK may safely send a batch again after a network failure.
- Revoked keys are refused (`401`). A key can only write to its own project.
- The backend rejects bodies larger than 64 KB (`413`).
- The backend must never log request bodies.

## Events

Every event has: `schema_version` (1), `event_id`, `run_id`, `trace_id` (32 hex characters each), `span_id` (16 hex), optional `parent_span_id`, `type`, `timestamp` (UTC, ISO 8601, ending in `Z`), `sdk_name` (`python`, `typescript`, `go`, `java`, `dotnet`) and `sdk_version`.

| Type | Additional fields (required in bold) |
|---|---|
| `AGENT_START` | **agent_name**, environment |
| `AGENT_END` | **status** (`success`, `error`, `cancelled`), **duration_ms**, error_category |
| `LLM_REQUEST` | **provider**, **model**, **operation** (`chat`, `completion`, `embedding`), tools_available_count |
| `LLM_RESPONSE` | **status**, **duration_ms**, tokens_in, tokens_out, tokens_total, stop_reason, tool_calls_requested_count, error_category, error_code |
| `TOOL_START` | **tool_name** |
| `TOOL_END` | **tool_name**, **status**, **duration_ms**, error_category, error_code |
| `ERROR` | **category**, code, exception_class, retryable |
| `RETRY` | **attempt**, **reason_category**, delay_ms |

A model call is an `LLM_REQUEST` and an `LLM_RESPONSE` sharing a `span_id`. A tool call is a `TOOL_START` and a `TOOL_END` sharing a `span_id`. `parent_span_id` links a span to the span that contains it, and the run's root span is the `span_id` of `AGENT_START` and `AGENT_END`.

Unknown fields are refused. Unknown event types are refused.

## Field rules

| Field kind | Rule |
|---|---|
| Labels (`agent_name`, `tool_name`, `model`) | `^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,63}$`, and must not look like private data |
| `environment` | same, up to 32 characters |
| `error_code`, `code` | `^[A-Za-z0-9_.-]{1,64}$`, and must not look like private data. SDKs send an HTTP status or a code from a fixed list of provider error codes |
| `exception_class` | a class name, `^[A-Za-z_][A-Za-z0-9_]{0,79}$` |
| `provider` | one of: openai, anthropic, gemini, mistral, ollama, bedrock, azure_openai, deepseek, groq, together, fireworks, openrouter, xai, perplexity, other |
| `category`, `error_category`, `reason_category` | one of: timeout, rate_limit, auth, network, provider_error, validation, tool_error, internal, unknown |
| `stop_reason` | one of: stop, length, tool_use, content_filter, error, other |
| Numbers | integers within fixed bounds (see the schema) |

**Looks like private data** means a value contains any of: 10 or more digits in a row, a JWT (`eyJ...`), an API key prefix (`sk-`, `pk-`, `rk-`, `kvq_`, `ghp_`, `xox...`) followed by a long token, 32 or more letters and digits in a row, or a UUID.

## Errors

SDKs never read an exception's message, arguments or traceback. They send:

- a **category**, chosen from the HTTP status code if the exception has one (401/403 `auth`, 408/504 `timeout`, 429 `rate_limit`, 4xx `validation`, 5xx `provider_error`), otherwise from the exception's class names (`timeout`, `ratelimit`, `connection`, `validation`...), otherwise `provider_error` for a model call, `tool_error` for a tool and `unknown` elsewhere;
- the exception's **class name**, if it is a plain identifier;
- a **code**: the HTTP status, or a provider error code only if it is on a fixed list.

## What developers must still do

Names are chosen by developers. The rules above reject sentences and anything that looks like an email address, key or number, but they cannot know that a label such as `acme_corp_renewal_bot` names a customer. Do not put customer information in agent, tool or model names.

## Changing the contract

Version 1 only changes by adding optional fields to a new schema version. A change that could carry content is not permitted. Every SDK has tests that validate its output against `schemas/telemetry-v1.schema.json`, and tests that fail if a field named like content (`prompt`, `messages`, `response`, `arguments`, `payload`, `metadata`, ...) appears anywhere in the schema.
