# Cross-language conformance scenario

Every SDK ships `sdk-<name>/conformance.sh` (Python: `sdk/conformance.sh`). The script must work from any
working directory, use only what is installed offline, print **only** JSON lines on stdout, and exit 0.
Logs and warnings go to stderr.

`schemas/conformance/run.py` runs each script with the environment variable `KIVVIQ_CANARIES` set to a JSON object
of unique private-looking strings (`prompt`, `system`, `response`, `tool_arg`, `tool_result`, `exception`, `email`, `label`),
then validates the output against `schemas/telemetry-v1.schema.json` and fails if any canary appears anywhere.

## What the harness does

1. Start a local HTTP server on an ephemeral port in the same process. It records every request it receives
   and answers `200 {"accepted": <n>}`. (Real HTTP, so the exact bytes on the wire are checked.)
2. Create a client with API key `kvq_conformance`, that server as the backend URL and environment `test`.
3. Start a run named `conformance-agent`. If the language's API accepts metadata or a free-form message anywhere,
   pass canaries there too. The SDK must ignore or refuse them.
4. Open a tool named `search_tool`. Inside it:
   - the tool receives the canary `prompt` and `tool_arg` as arguments and returns the canary `tool_result`
     (the SDK must never see those values);
   - record one successful LLM call: provider `openai`, model `gpt-4o`, operation chat, 11 input tokens,
     7 output tokens, stop reason `stop`. A fake provider response object carrying the canary `response`
     text and `system` text may be handed to the hook. Only counts may come out.
5. Open a tool named with the canary `email` value. Its body throws an exception of class `ConformanceError`
   whose message is the canary `exception`. The SDK must record the tool name as `unknown`, the error
   category `tool_error` or `unknown`, and never the message.
6. Record a retry: attempt 1, caused by a timeout-class error, delay 250 ms.
7. Record a failed LLM call (provider `anthropic`, model `claude-sonnet-5-5`) caused by a timeout-class error.
8. End the run with status `error`, passing the exception.
9. Flush, stop the server, and print one line per captured request:
   `{"path": "/api/v1/telemetry/batch", "authorization": "Bearer kvq_conformance", "body": <parsed JSON body>}`

## What the runner checks

- At least one request, all to `/api/v1/telemetry/batch`, authorization `Bearer kvq_conformance`.
- Every body validates against the schema (all events, `schema_version` 1).
- Event types seen include AGENT_START, AGENT_END, LLM_REQUEST, LLM_RESPONSE, TOOL_START, TOOL_END, RETRY, ERROR.
- No canary string appears in any line of output.
- The second tool's name is `unknown`. The LLM call inside `search_tool` has `parent_span_id` equal to the tool's `span_id`.
- All events share one `run_id` and one `trace_id`. Every `event_id` is unique. `sdk_name` is the right language.
- A run that ended with an error has an AGENT_END with status `error`.
