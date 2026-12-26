import test from "node:test";
import assert from "node:assert/strict";
import { CODE_RE, CLASS_RE, ENV_RE, LABEL_RE, PRIVATE_PATTERNS, CATEGORIES, PROVIDERS, STOP_REASONS } from "../src/sanitize";
import { CANARIES, readSchema, validateAgainst } from "./helpers";

const schema = readSchema();

const FORBIDDEN_FIELD_NAMES = new Set([
  "prompt", "prompts", "messages", "message", "system_prompt", "system", "response", "responses", "completion", "content", "text",
  "arguments", "args", "input", "inputs", "output", "outputs", "result", "results", "payload", "metadata", "error_message",
  "exception_message", "traceback", "stack_trace", "context", "documents", "query", "body", "data", "labels", "tags", "attributes",
  "user_id", "user", "email",
]);

function* objects(node: any): Generator<any> {
  if (Array.isArray(node)) for (const n of node) yield* objects(n);
  else if (node && typeof node === "object") {
    if (node.type === "object") yield node;
    for (const v of Object.values(node)) yield* objects(v);
  }
}

test("the contract refuses unknown fields everywhere and has no content-like field names", () => {
  const objs = [...objects(schema)];
  assert.ok(objs.length >= 9);
  const names = new Set<string>();
  for (const o of objs) {
    assert.equal(o.additionalProperties, false);
    for (const k of Object.keys(o.properties ?? {})) names.add(k);
  }
  for (const n of names) assert.ok(!FORBIDDEN_FIELD_NAMES.has(n), n);
});

test("every string field is pinned by an enum, a const or a pattern; numbers are bounded", () => {
  for (const [name, def] of Object.entries<any>(schema.$defs)) {
    for (const [field, spec] of Object.entries<any>(def.properties)) {
      if (spec.type === "string") assert.ok(spec.enum || spec.pattern, `${name}.${field}`);
      if (spec.type === "integer") assert.ok(spec.minimum !== undefined && spec.maximum !== undefined, `${name}.${field}`);
    }
  }
});

const find = (field: string) => {
  for (const def of Object.values<any>(schema.$defs)) if (def.properties[field]) return def.properties[field];
  throw new Error("no such field " + field);
};

test("the SDK's patterns behave like the schema's, on a battery of samples", () => {
  const samples = ["support-agent", "a".repeat(64), "a".repeat(65), "x y", "", "-a", "a/b:c.d_e-f", "jane@x.com", "1234567890", "12345678901", "kvq_abcdefghijklmnop",
    "eyJhbGciOiJIUzI1NiJ9", "550e8400-e29b-41d4-a716-446655440000", "a".repeat(32), "tool\n", CANARIES.label];
  const checks: [string, (v: string) => boolean][] = [
    ["agent_name", (v) => LABEL_RE.test(v)],
    ["tool_name", (v) => LABEL_RE.test(v)],
    ["model", (v) => LABEL_RE.test(v)],
    ["environment", (v) => ENV_RE.test(v)],
    ["exception_class", (v) => CLASS_RE.test(v)],
    ["error_code", (v) => CODE_RE.test(v)],
  ];
  for (const [field, sdkAccepts] of checks) {
    const spec = find(field);
    const sdkFull = (v: string) => sdkAccepts(v) && !PRIVATE_PATTERNS.some((p) => p.test(v));
    for (const v of samples) {
      const schemaOk = validateAgainst({ $defs: {}, ...spec }, v).length === 0;
      if (field === "exception_class") assert.equal(CLASS_RE.test(v), new RegExp(spec.pattern).test(v), `${field}: ${JSON.stringify(v)}`);
      else assert.equal(sdkFull(v), schemaOk, `${field}: ${JSON.stringify(v)}`);
    }
  }
});

test("the private-data patterns are the schema's, one for one", () => {
  const notAny: any[] = find("agent_name").not.anyOf;
  const ours = PRIVATE_PATTERNS.map((p) => p.source.replace(/\\\//g, "/")).sort();
  const theirs = notAny.map((n) => n.pattern.replace(/\\\//g, "/")).sort();
  assert.deepEqual(ours, theirs);
});

test("the vocabularies match the schema", () => {
  const enumOf = (field: string) => new Set<string>(find(field).enum);
  assert.deepEqual(PROVIDERS, enumOf("provider"));
  assert.deepEqual(STOP_REASONS, enumOf("stop_reason"));
  assert.deepEqual(CATEGORIES, enumOf("error_category"));
  assert.deepEqual(CATEGORIES, enumOf("reason_category"));
  assert.deepEqual(CATEGORIES, enumOf("category"));
});

test("the helper validator itself rejects bad batches (so passing means something)", () => {
  const bad = { schema_version: 1, events: [{ schema_version: 1, type: "TOOL_START", message: "hi" }] };
  assert.ok(validateAgainst(schema, bad).length > 0);
  assert.ok(validateAgainst(schema, { schema_version: 1, events: [] }).length > 0);
  assert.ok(validateAgainst(schema, { schema_version: 2, events: [] }).length > 0);
});
