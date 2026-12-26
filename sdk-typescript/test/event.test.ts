import test, { describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ALL_EVENT_TYPES, allowedFields, buildEvent, EventType, newId, newSpanId, TelemetryError, type EventIds } from "../src/event";
import { SDK_VERSION } from "../src/config";
import { assertValidBatch, CANARIES, sdkRoot } from "./helpers";

const IDS: EventIds = { runId: "a".repeat(32), traceId: "b".repeat(32), spanId: "c".repeat(16) };

/** One valid example of every event type. */
const EXAMPLES: Record<string, any> = {
  AGENT_START: { agent_name: "support-agent", environment: "production" },
  AGENT_END: { status: "success", duration_ms: 1200 },
  LLM_REQUEST: { provider: "openai", model: "gpt-4o-mini", operation: "chat", tools_available_count: 2 },
  LLM_RESPONSE: { status: "success", duration_ms: 800, tokens_in: 10, tokens_out: 20, tokens_total: 30, stop_reason: "stop", tool_calls_requested_count: 0 },
  TOOL_START: { tool_name: "web_search" },
  TOOL_END: { tool_name: "web_search", status: "error", duration_ms: 50, error_category: "timeout", error_code: "504" },
  ERROR: { category: "rate_limit", code: "429", exception_class: "RateLimitError", retryable: true },
  RETRY: { attempt: 2, reason_category: "rate_limit", delay_ms: 500 },
};

const build = (type: string, fields: object, ids: EventIds = IDS) => buildEvent(type as EventType, ids, fields as any);

test("every event type has an example, and there are exactly the eight approved types", () => {
  assert.deepEqual(new Set(Object.keys(EXAMPLES)), ALL_EVENT_TYPES);
  assert.equal(ALL_EVENT_TYPES.size, 8);
});

for (const type of Object.keys(EXAMPLES)) {
  test(`valid ${type} matches the contract`, () => {
    const event = build(type, EXAMPLES[type], { ...IDS, parentSpanId: "d".repeat(16) });
    assertValidBatch([event]);
    assert.equal(event.type, type);
    assert.equal(event.sdk_name, "typescript");
    assert.equal(event.sdk_version, "0.3.0");
    assert.match(event.timestamp, /Z$/);
  });
}

test("all types in one batch validate", () => {
  assertValidBatch(Object.entries(EXAMPLES).map(([t, f]) => build(t, f)));
});

test("sdk_version is 0.3.0 and package.json agrees", () => {
  assert.equal(SDK_VERSION, "0.3.0");
  const pkg = JSON.parse(fs.readFileSync(path.join(sdkRoot(), "package.json"), "utf8"));
  assert.equal(pkg.version, SDK_VERSION);
});

test("event ids are unique and identifiers have the right shape", () => {
  const ids = new Set(Array.from({ length: 50 }, () => build("TOOL_START", { tool_name: "x" }).event_id));
  assert.equal(ids.size, 50);
  assert.match(newId(), /^[0-9a-f]{32}$/);
  assert.match(newSpanId(), /^[0-9a-f]{16}$/);
});

describe("refusals", () => {
  const contentFields = ["prompt", "messages", "system_prompt", "response", "content", "arguments", "input", "output", "message",
    "error_message", "metadata", "payload", "text", "result", "args", "tool_args", "tool_result"];
  for (const field of contentFields) {
    test(`content field '${field}' does not exist on any event type`, () => {
      for (const type of Object.keys(EXAMPLES)) {
        assert.throws(() => build(type, { ...EXAMPLES[type], [field]: CANARIES.response }), TelemetryError, `${type}.${field}`);
      }
    });
  }

  test("a field named __proto__ is refused, not merged", () => {
    const hostile = JSON.parse('{"tool_name":"x","__proto__":{"polluted":1}}');
    assert.throws(() => build("TOOL_START", hostile), TelemetryError);
    assert.equal(({} as any).polluted, undefined);
  });

  test("the old content event types are gone", () => {
    for (const old of ["USER_INPUT", "OUTPUT", "LLM_CALL", "TOOL_CALL", "LOG", "toString", "constructor", "__proto__"]) {
      assert.throws(() => build(old, { message: "hi" }), TelemetryError, old);
    }
    assert.equal((EventType as any).USER_INPUT, undefined);
    assert.equal((EventType as any).LLM_CALL, undefined);
  });

  test("missing required field", () => {
    assert.throws(() => build("TOOL_START", {}), TelemetryError);
    assert.throws(() => build("TOOL_START", { tool_name: null }), TelemetryError);
  });

  test("a required label must be plain", () => {
    assert.throws(() => build("TOOL_START", { tool_name: CANARIES.label }), TelemetryError);
    assert.throws(() => build("AGENT_START", { agent_name: CANARIES.email }), TelemetryError);
    assert.throws(() => build("LLM_REQUEST", { provider: "openai", model: "my customer's model", operation: "chat" }), TelemetryError);
  });

  test("a bad enum is refused", () => {
    assert.throws(() => build("TOOL_END", { tool_name: "x", status: "maybe", duration_ms: 1 }), TelemetryError);
    assert.throws(() => build("AGENT_END", { status: "banana", duration_ms: 1 }), TelemetryError);
    assert.throws(() => build("LLM_REQUEST", { provider: "my-own", model: "m", operation: "chat" }), TelemetryError);
    assert.throws(() => build("LLM_REQUEST", { provider: "openai", model: "m", operation: "chat with me" }), TelemetryError);
  });

  test("required numbers are bounded", () => {
    assert.throws(() => build("TOOL_END", { tool_name: "x", status: "success", duration_ms: -1 }), TelemetryError);
    assert.throws(() => build("TOOL_END", { tool_name: "x", status: "success", duration_ms: 86_400_001 }), TelemetryError);
    assert.throws(() => build("TOOL_END", { tool_name: "x", status: "success", duration_ms: 1.5 }), TelemetryError);
    assert.throws(() => build("RETRY", { attempt: 0, reason_category: "unknown" }), TelemetryError);
  });

  test("bad identifiers are refused", () => {
    assert.throws(() => build("TOOL_START", { tool_name: "x" }, { ...IDS, runId: "nope" }), TelemetryError);
    assert.throws(() => build("TOOL_START", { tool_name: "x" }, { ...IDS, parentSpanId: "short" }), TelemetryError);
    assert.throws(() => build("TOOL_START", { tool_name: "x" }, { ...IDS, spanId: "A".repeat(16) }), TelemetryError);
  });

  test("an invalid optional field is dropped, not fatal", () => {
    const event = build("LLM_RESPONSE", { status: "success", duration_ms: 1, tokens_in: -5, tokens_out: "lots", error_code: CANARIES.email, stop_reason: "whatever" });
    for (const k of ["tokens_in", "tokens_out", "error_code", "stop_reason"]) assert.equal(k in event, false, k);
    assert.equal(JSON.stringify(event).includes(CANARIES.email), false);
  });

  test("undefined and null optionals are omitted", () => {
    const event = build("AGENT_START", { agent_name: "a", environment: undefined });
    assert.equal("environment" in event, false);
    assert.equal("environment" in build("AGENT_START", { agent_name: "a", environment: null }), false);
  });

  test("an optional environment that is free text is dropped", () => {
    assert.equal("environment" in build("AGENT_START", { agent_name: "a", environment: "my secret env" }), false);
  });
});

test("allowed fields match the shared schema exactly (no extra, none missing)", () => {
  const schema = JSON.parse(fs.readFileSync(path.join(sdkRoot(), "..", "schemas", "telemetry-v1.schema.json"), "utf8"));
  const common = ["schema_version", "event_id", "run_id", "trace_id", "span_id", "parent_span_id", "type", "timestamp", "sdk_name", "sdk_version"];
  assert.deepEqual(new Set(Object.keys(schema.$defs)), ALL_EVENT_TYPES);
  for (const type of Object.keys(schema.$defs)) {
    const def = schema.$defs[type];
    const { required, optional } = allowedFields(type as EventType);
    assert.deepEqual(new Set([...common, ...required, ...optional]), new Set(Object.keys(def.properties)), type);
    const commonRequired = common.filter((f) => f !== "parent_span_id");
    assert.deepEqual(new Set([...commonRequired, ...required]), new Set(def.required), type);
  }
});
