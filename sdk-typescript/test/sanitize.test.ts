import test, { describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as sanitize from "../src/sanitize";
import { _resetWarned } from "../src/logger";
import { CANARIES, captureLogs } from "./helpers";

beforeEach(() => _resetWarned());

describe("labels", () => {
  const good = [
    "support-agent", "web_search", "gpt-4o-mini-2024-07-18", "llama3.1:8b", "claude-sonnet-4-5-20250929",
    "models/gemini-2.0-flash", "us.anthropic.claude-3-5-sonnet-20241022-v2:0", "A", "ab-".repeat(21) + "a",
  ];
  for (const v of good) test(`plain label passes: ${v.slice(0, 30)}`, () => assert.equal(sanitize.isSafeLabel(v), true));

  const bad: unknown[] = [
    "", " ", "customer Jane Doe", "jane@example.com", "x".repeat(65), "-leading-dash", "ab-".repeat(22),
    "summary of the quarterly report", null, undefined, 123, ["a"], { a: 1 },
    "call_08012345678", "sk-proj-abcdefghijklmnop", "kvq_abcdefghijklmnopqrstuv", "eyJhbGciOiJIUzI1NiJ9abc",
    "a".repeat(32), "550e8400-e29b-41d4-a716-446655440000", "abc\n", "abc\ndef", CANARIES.label, CANARIES.email,
  ];
  for (const v of bad) test(`private-looking or malformed label fails: ${JSON.stringify(v)?.slice(0, 30)}`, () => assert.equal(sanitize.isSafeLabel(v), false));

  test("a trailing newline does not slip through ($ is end-of-input only)", () => {
    assert.equal(sanitize.isSafeLabel("tool\n"), false);
  });

  test("cleanLabel falls back to 'unknown' and never logs the value", async () => {
    const { result, text } = await captureLogs(() => sanitize.cleanLabel("customer Jane Doe jane@example.com", "tool name"), { debug: true });
    assert.equal(result, "unknown");
    assert.match(text, /tool name/); // it says WHAT was rejected...
    assert.ok(!text.includes("Jane") && !text.includes("example.com")); // ...never the value
  });

  test("the warning is shown once per kind", async () => {
    const { text } = await captureLogs(() => {
      sanitize.cleanLabel("a b", "tool name");
      sanitize.cleanLabel("c d", "tool name");
    });
    assert.equal(text.split("tool name").length - 1, 1);
  });

  test("environment", () => {
    assert.equal(sanitize.cleanEnvironment("production"), "production");
    assert.equal(sanitize.cleanEnvironment(""), undefined);
    assert.equal(sanitize.cleanEnvironment(undefined), undefined);
    assert.equal(sanitize.cleanEnvironment("my secret env"), undefined);
    assert.equal(sanitize.cleanEnvironment("x".repeat(33)), undefined);
    assert.equal(sanitize.cleanEnvironment("ab-".repeat(10) + "ab"), "ab-".repeat(10) + "ab"); // 32 characters
    assert.equal(sanitize.cleanEnvironment("x".repeat(32)), undefined); // 32 letters in a row looks like a token
  });

  test("codes and class names use their own rules", () => {
    assert.equal(sanitize.isSafeCode("rate_limit_exceeded"), true);
    assert.equal(sanitize.isSafeCode("429"), true);
    assert.equal(sanitize.isSafeCode("has space"), false);
    assert.equal(sanitize.isSafeCode("1".repeat(10)), false);
    assert.equal(sanitize.isSafeClassName("RateLimitError"), true);
    assert.equal(sanitize.isSafeClassName("Bad Name!"), false);
    assert.equal(sanitize.isSafeClassName("9Lives"), false);
    assert.equal(sanitize.isSafeClassName("a-b"), false);
  });
});

describe("looksPrivate", () => {
  const private_ = ["jane@example.com", "1234567890", "eyJhbGciOiJIUzI1NiJ9", "sk-abcdefghijklmnop", "ghp_abcdefghijklmnop", "xoxb-abcdefghijklmnop",
    "a".repeat(32), "550e8400-e29b-41d4-a716-446655440000"];
  // The email itself is caught by the label pattern (@), not by looksPrivate; check the rest here.
  for (const v of private_.slice(1)) test(`private: ${v.slice(0, 24)}`, () => assert.equal(sanitize.looksPrivate(v), true));
  for (const v of ["support-agent", "123456789", "gpt-4o", "a".repeat(31)]) test(`not private: ${v}`, () => assert.equal(sanitize.looksPrivate(v), false));
});

describe("numbers", () => {
  test("safeInt", () => {
    assert.equal(sanitize.safeInt(5, 10), 5);
    assert.equal(sanitize.safeInt(5.0, 10), 5);
    assert.equal(sanitize.safeInt(0, 10), 0);
    assert.equal(sanitize.safeInt(true, 10), undefined);
    assert.equal(sanitize.safeInt(-1, 10), undefined);
    assert.equal(sanitize.safeInt(11, 10), undefined);
    assert.equal(sanitize.safeInt(2.5, 10), undefined);
    assert.equal(sanitize.safeInt("5", 10), undefined);
    assert.equal(sanitize.safeInt(NaN, 10), undefined);
    assert.equal(sanitize.safeInt(Infinity, 10), undefined);
    assert.equal(sanitize.safeInt(-Infinity, 10), undefined);
    assert.equal(sanitize.safeInt(5n, 10), undefined);
    assert.equal(sanitize.safeInt(null, 10), undefined);
    assert.equal(sanitize.safeInt(undefined, 10), undefined);
    assert.equal(sanitize.safeInt(150, 599, 100), 150);
    assert.equal(sanitize.safeInt(99, 599, 100), undefined);
  });
});

describe("vocabulary", () => {
  test("provider names", () => {
    assert.equal(sanitize.cleanProvider("azure-openai"), "azure_openai");
    assert.equal(sanitize.cleanProvider("OpenAI"), "openai");
    assert.equal(sanitize.cleanProvider("some customer's provider"), "other");
    assert.equal(sanitize.cleanProvider(undefined), "other");
    assert.equal(sanitize.cleanProvider({}), "other");
  });

  const stops: [unknown, string | undefined][] = [
    ["stop", "stop"], ["end_turn", "stop"], ["max_tokens", "length"], ["tool_calls", "tool_use"], ["STOP", "stop"],
    ["SAFETY", "content_filter"], ["guardrail_intervened", "content_filter"], ["who knows", "other"],
    ["FinishReason.STOP", "stop"], [null, undefined], [undefined, undefined], ["", undefined], [42, "other"],
    [{ name: "MAX_TOKENS" }, "length"], [{ name: 5 }, "other"], ["constructor", "other"], ["__proto__", "other"],
  ];
  for (const [raw, expected] of stops) test(`stop reason ${JSON.stringify(raw)} -> ${expected}`, () => assert.equal(sanitize.normalizeStopReason(raw), expected));
});

// ── Exceptions ────────────────────────────────────────

class RateLimitError extends Error {
  status = 429;
}
class WeirdError extends Error {}

describe("categorizeException", () => {
  test("status 429 is rate_limit and retryable", () => {
    assert.deepEqual(sanitize.categorizeException(new RateLimitError("x"), "llm"), {
      category: "rate_limit", exception_class: "RateLimitError", retryable: true, code: "429",
    });
  });

  const statuses: [number, string][] = [[401, "auth"], [403, "auth"], [408, "timeout"], [504, "timeout"], [400, "validation"], [422, "validation"], [500, "provider_error"], [503, "provider_error"]];
  for (const [status, category] of statuses) {
    test(`status ${status} via err.response.status -> ${category}`, () => {
      const info = sanitize.categorizeException(Object.assign(new Error("body that must never be read"), { response: { status } }), "llm");
      assert.equal(info.category, category);
      assert.equal(info.code, String(status));
    });
  }

  test("status from statusCode, status_code and AWS $metadata", () => {
    assert.equal(sanitize.categorizeException(Object.assign(new Error("x"), { statusCode: 401 })).category, "auth");
    assert.equal(sanitize.categorizeException(Object.assign(new Error("x"), { status_code: 503 })).category, "provider_error");
    assert.equal(sanitize.categorizeException(Object.assign(new Error("x"), { $metadata: { httpStatusCode: 429 } })).category, "rate_limit");
  });

  test("a string or out-of-range status is ignored", () => {
    assert.equal(sanitize.categorizeException(Object.assign(new WeirdError("x"), { status: "500" }), "llm").code, undefined);
    assert.equal(sanitize.categorizeException(Object.assign(new WeirdError("x"), { status: 99 }), "llm").code, undefined);
    assert.equal(sanitize.categorizeException(Object.assign(new WeirdError("x"), { status: 700 }), "llm").code, undefined);
  });

  test("name mapping from class names", () => {
    class TimeoutError extends Error {}
    class ConnectionResetError extends Error {}
    class ValidationFailed extends Error {}
    class AuthenticationError extends Error {}
    assert.equal(sanitize.categorizeException(new TimeoutError("x")).category, "timeout");
    assert.equal(sanitize.categorizeException(new ConnectionResetError("x")).category, "network");
    assert.equal(sanitize.categorizeException(new ValidationFailed("x")).category, "validation");
    assert.equal(sanitize.categorizeException(new AuthenticationError("x")).category, "auth");
    assert.equal(sanitize.categorizeException(new TypeError("x")).category, "validation");
    assert.equal(sanitize.categorizeException(new RangeError("x")).category, "validation");
  });

  test("name and Node code labels count (DOMException TimeoutError, ECONNRESET)", () => {
    const dom = Object.assign(new Error("x"), { name: "TimeoutError" });
    assert.equal(sanitize.categorizeException(dom).category, "timeout");
    assert.equal(sanitize.categorizeException(Object.assign(new Error("x"), { code: "ECONNRESET" })).category, "network");
    assert.equal(sanitize.categorizeException(Object.assign(new Error("x"), { code: "ETIMEDOUT" })).category, "timeout");
  });

  test("the generic bucket depends on the context", () => {
    assert.equal(sanitize.categorizeException(new WeirdError("x"), "llm").category, "provider_error");
    assert.equal(sanitize.categorizeException(new WeirdError("x"), "tool").category, "tool_error");
    assert.equal(sanitize.categorizeException(new WeirdError("x"), "internal").category, "unknown");
    assert.equal(sanitize.categorizeException(new WeirdError("x")).category, "unknown");
  });

  test("a TypeError inside a tool is a tool_error, but a 4xx status stays validation", () => {
    assert.equal(sanitize.categorizeException(new TypeError("x"), "tool").category, "tool_error");
    assert.equal(sanitize.categorizeException(Object.assign(new TypeError("x"), { status: 422 }), "tool").category, "validation");
  });

  test("retryable", () => {
    assert.equal(sanitize.categorizeException(Object.assign(new WeirdError("x"), { status: 502 })).retryable, true);
    assert.equal(sanitize.categorizeException(Object.assign(new WeirdError("x"), { status: 401 })).retryable, false);
    assert.equal(sanitize.categorizeException(new WeirdError("x")).retryable, false);
  });

  test("the message, args, cause and stack are never READ", () => {
    const touched: string[] = [];
    const err: any = new WeirdError("seed");
    void err.stack; // Materialize the lazy stack before installing getters.
    for (const key of ["message", "stack", "cause", "args", "arguments", "toString", "valueOf"]) {
      Object.defineProperty(err, key, {
        configurable: true,
        get() {
          touched.push(key);
          return CANARIES.exception;
        },
      });
    }
    const info = sanitize.categorizeException(err, "tool");
    assert.deepEqual(touched, []);
    assert.equal(info.category, "tool_error");
  });

  test("a failing message getter cannot reach the result or break anything", () => {
    const err: any = new WeirdError("seed");
    Object.defineProperty(err, "message", { get() { throw new Error("boom"); } });
    assert.doesNotThrow(() => sanitize.categorizeException(err));
  });

  test("the message is not even used to choose a category", () => {
    const info = sanitize.categorizeException(new WeirdError("this looks like a timeout and a 429 rate limit"), "tool");
    assert.equal(info.category, "tool_error");
  });

  test("canaries in message, cause, name, code and type never reach the result", () => {
    const err: any = new WeirdError(`${CANARIES.exception} ${CANARIES.email}`);
    err.cause = new Error(CANARIES.prompt);
    err.name = CANARIES.system; // free text in `name` is used only to pick a category, never sent
    err.code = CANARIES.response;
    err.type = CANARIES.tool_arg;
    err.body = { error: { code: CANARIES.tool_result, message: CANARIES.prompt } };
    const out = JSON.stringify(sanitize.categorizeException(err, "tool"));
    for (const v of Object.values(CANARIES)) assert.ok(!out.includes(v), v);
  });

  test("provider code only from the fixed vocabulary", () => {
    class E extends Error { code = "rate_limit_exceeded"; }
    class Free extends Error { code = "please contact jane@example.com"; }
    assert.equal(sanitize.categorizeException(new E("x")).code, "rate_limit_exceeded");
    assert.equal("code" in sanitize.categorizeException(new Free("x")), false);
  });

  test("provider code from body, error and AWS shapes", () => {
    class Body extends Error { body = { error: { code: "context_length_exceeded", message: "the secret prompt" } }; }
    class SdkErr extends Error { error = { type: "overloaded_error", message: "secret" }; }
    class Aws extends Error { name = "ThrottlingException"; }
    assert.equal(sanitize.categorizeException(new Body("x")).code, "context_length_exceeded");
    assert.equal(sanitize.categorizeException(new SdkErr("x")).code, "overloaded_error");
    assert.equal(sanitize.categorizeException(new Aws("x")).code, "ThrottlingException");
    assert.equal(sanitize.categorizeException(new Aws("x")).category, "rate_limit");
  });

  test("odd class names are replaced by 'Exception'", () => {
    const weird = class {};
    Object.defineProperty(weird, "name", { value: "Bad Name!" });
    const leaky = class {};
    Object.defineProperty(leaky, "name", { value: "jane_doe_08012345678" });
    const anon = new (class extends Error {})("x");
    assert.equal(sanitize.categorizeException(new weird()).exception_class, "Exception");
    assert.equal(sanitize.categorizeException(new leaky()).exception_class, "Exception");
    assert.equal(sanitize.categorizeException(anon).exception_class, "Exception");
  });

  test("a thrown string, number, null or undefined gives a category and no class and no text", () => {
    for (const thrown of [CANARIES.exception, 42, null, undefined, true, Symbol("x")]) {
      const info = sanitize.categorizeException(thrown, "tool");
      assert.equal(info.category, "tool_error");
      assert.equal("exception_class" in info, false);
      assert.equal("code" in info, false);
      assert.ok(!JSON.stringify(info).includes("CANARY"));
    }
  });

  test("an object with a hostile prototype or Proxy cannot make it throw", () => {
    const proxy = new Proxy({}, { get() { throw new Error("trap"); }, getPrototypeOf() { throw new Error("trap"); } });
    assert.doesNotThrow(() => sanitize.categorizeException(proxy));
    assert.doesNotThrow(() => sanitize.categorizeException(Object.create(null)));
  });
});
