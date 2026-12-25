import test, { describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { Kivviq, Run } from "../src";
import { EventType } from "../src/event";
import { FLUSH_AT_EVENTS } from "../src/config";
import { assertValidBatch, CANARIES, makeKivviq, resetState, startServer, withServer } from "./helpers";

beforeEach(() => resetState());

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("lifecycle", () => {
  test("startRun never touches the network (fetch is not called, backend may not even exist)", async () => {
    const realFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (() => { calls++; throw new Error("network!"); }) as typeof fetch;
    try {
      const k = new Kivviq({ apiKey: "kvq_x", backendUrl: "http://127.0.0.1:1" });
      const t0 = performance.now();
      const run = k.startRun("support-agent");
      assert.ok(run instanceof Run); // synchronous: not a promise
      assert.equal(typeof (run as any).then, "undefined");
      assert.ok(performance.now() - t0 < 50);
      assert.equal(calls, 0);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test("nothing is sent until the run ends; end sends one batch with the right headers and body", () =>
    withServer(async (s) => {
      const run = makeKivviq(s, { environment: "staging" }).startRun("support-agent");
      await sleep(30);
      assert.equal(s.seen.length, 0);
      assert.equal(await run.end("success"), true);
      assert.equal(s.seen.length, 1);
      const req = s.seen[0];
      assert.equal(req.method, "POST");
      assert.equal(req.path, "/api/v1/telemetry/batch");
      assert.equal(req.headers.authorization, "Bearer kvq_test_key");
      assert.equal(req.headers["content-type"], "application/json");
      assert.equal(req.body.schema_version, 1);
      assert.deepEqual(s.types(), [EventType.AGENT_START, EventType.AGENT_END]);
      assertValidBatch(s.events());
    }));

  test("events share run and trace ids; AGENT_START carries name and environment", () =>
    withServer(async (s) => {
      const run = makeKivviq(s).startRun("billing-bot");
      const k2 = makeKivviq(s, { environment: "production" });
      const run2 = k2.startRun("billing-bot");
      await run.end();
      await run2.end();
      const mine = s.events().filter((e) => e.run_id === run.runId);
      assert.deepEqual(new Set(mine.map((e) => e.trace_id)), new Set([run.traceId]));
      const start = s.of("AGENT_START").find((e) => e.run_id === run2.runId)!;
      assert.equal(start.agent_name, "billing-bot");
      assert.equal(start.environment, "production");
      assert.equal("environment" in s.of("AGENT_START").find((e) => e.run_id === run.runId)!, false);
    }));

  test("AGENT_END has status and duration", () =>
    withServer(async (s) => {
      const run = makeKivviq(s).startRun("a");
      await sleep(25);
      await run.end("success");
      const end = s.of("AGENT_END")[0];
      assert.equal(end.status, "success");
      assert.ok((end.duration_ms as number) >= 15);
      assert.equal("error_category" in end, false);
    }));

  test("an error end records category, class name and an ERROR event, and reads no message", () =>
    withServer(async (s) => {
      class RateLimitError extends Error { status = 429; }
      const run = makeKivviq(s).startRun("a");
      await run.end("error", new RateLimitError(CANARIES.exception));
      const err = s.of("ERROR")[0];
      assert.equal(err.category, "rate_limit");
      assert.equal(err.exception_class, "RateLimitError");
      assert.equal(err.code, "429");
      assert.equal(err.retryable, true);
      assert.equal(s.of("AGENT_END")[0].error_category, "rate_limit");
      assert.ok(!s.raw().includes(CANARIES.exception));
    }));

  test("error end without an error object uses the first recorded failure's category, else unknown", () =>
    withServer(async (s) => {
      const k = makeKivviq(s);
      const a = k.startRun("a");
      await assert.rejects(async () => a.withTool("t", async () => { throw new TypeError("x"); }));
      await a.end("error");
      const b = k.startRun("b");
      await b.end("error");
      const ends = s.of("AGENT_END");
      assert.equal(ends.find((e) => e.run_id === a.runId)!.error_category, "tool_error");
      assert.equal(ends.find((e) => e.run_id === b.runId)!.error_category, "unknown");
    }));

  test("cancelled status", () =>
    withServer(async (s) => {
      await makeKivviq(s).startRun("a").end("cancelled");
      assert.equal(s.of("AGENT_END")[0].status, "cancelled");
    }));

  test("an unknown status becomes error", () =>
    withServer(async (s) => {
      await makeKivviq(s).startRun("a").end("banana" as any);
      assert.equal(s.of("AGENT_END")[0].status, "error");
    }));

  test("success status ignores an error argument", () =>
    withServer(async (s) => {
      await makeKivviq(s).startRun("a").end("success", new Error(CANARIES.exception));
      assert.equal(s.of("ERROR").length, 0);
      assert.equal("error_category" in s.of("AGENT_END")[0], false);
    }));

  test("a string passed where the old API took an error message is never recorded", () =>
    withServer(async (s) => {
      await makeKivviq(s).startRun("a").end("error", CANARIES.exception as any);
      assert.ok(!s.raw().includes(CANARIES.exception));
      assert.equal(s.of("AGENT_END")[0].status, "error");
    }));

  test("ending twice: the second call does nothing and returns false", () =>
    withServer(async (s) => {
      const run = makeKivviq(s).startRun("a");
      assert.equal(await run.end(), true);
      assert.equal(await run.end("error"), false);
      assert.equal(s.of("AGENT_END").length, 1);
      assert.equal(s.seen.length, 1);
    }));

  test("events recorded after the run ended are dropped", () =>
    withServer(async (s) => {
      const run = makeKivviq(s).startRun("a");
      await run.end();
      run.retry(1);
      await run.withTool("late", async () => {});
      run.recordLlmCall({ provider: "openai", model: "gpt-4o", startedAt: Date.now() });
      assert.equal(await run.flush(), true);
      assert.equal(s.seen.length, 1);
    }));

  test("a bad agent name is replaced by 'unknown'", () =>
    withServer(async (s) => {
      await makeKivviq(s).startRun(CANARIES.label).end();
      assert.equal(s.of("AGENT_START")[0].agent_name, "unknown");
      assert.ok(!s.raw().includes(CANARIES.label));
    }));

  test("a bad environment is dropped", () =>
    withServer(async (s) => {
      await makeKivviq(s, { environment: CANARIES.label }).startRun("a").end();
      assert.equal("environment" in s.of("AGENT_START")[0], false);
    }));

  test("start and end of a non-string name do not throw", () =>
    withServer(async (s) => {
      const run = makeKivviq(s).startRun(undefined as any);
      assert.equal(await run.end(), true);
      assert.equal(s.of("AGENT_START")[0].agent_name, "unknown");
    }));
});

describe("tools and span nesting", () => {
  test("a tool records a START/END span pair under the root span", () =>
    withServer(async (s) => {
      const run = makeKivviq(s).startRun("a");
      const out = await run.withTool("web_search", async () => "result");
      assert.equal(out, "result"); // the function's own value comes back
      await run.end();
      const start = s.of("TOOL_START")[0], end = s.of("TOOL_END")[0];
      assert.equal(start.span_id, end.span_id);
      assert.equal(end.status, "success");
      assert.equal(end.tool_name, "web_search");
      assert.equal(end.parent_span_id, run.rootSpanId);
      assertValidBatch(s.events());
    }));

  test("withTool works for a synchronous function and returns synchronously", () =>
    withServer(async (s) => {
      const run = makeKivviq(s).startRun("a");
      const v = run.withTool("sync_tool", () => 7);
      assert.equal(v, 7);
      await run.end();
      assert.equal(s.of("TOOL_END")[0].status, "success");
    }));

  test("a failing tool is recorded and its original error is re-thrown (same object)", () =>
    withServer(async (s) => {
      const run = makeKivviq(s).startRun("a");
      const boom = new Error(CANARIES.exception);
      await assert.rejects(run.withTool("lookup", async () => { throw boom; }), (e) => e === boom);
      assert.throws(() => run.withTool("lookup2", () => { throw boom; }), (e) => e === boom);
      await run.end();
      const ends = s.of("TOOL_END");
      assert.deepEqual(ends.map((e) => e.status), ["error", "error"]);
      assert.equal(ends[0].error_category, "tool_error");
      assert.equal(s.of("ERROR")[0].exception_class, "Error");
      assert.ok(!s.raw().includes(CANARIES.exception));
    }));

  test("a tool that throws undefined or a string is still recorded as failed", () =>
    withServer(async (s) => {
      const run = makeKivviq(s).startRun("a");
      await assert.rejects(run.withTool("t1", async () => { throw undefined; }));
      await assert.rejects(run.withTool("t2", async () => { throw CANARIES.exception; }));
      await run.end();
      assert.deepEqual(s.of("TOOL_END").map((e) => e.status), ["error", "error"]);
      assert.ok(!s.raw().includes(CANARIES.exception));
    }));

  test("a tool name must be a plain label", () =>
    withServer(async (s) => {
      const run = makeKivviq(s).startRun("a");
      await run.withTool(CANARIES.label, async () => {});
      await run.withTool(CANARIES.email, async () => {});
      await run.end();
      assert.deepEqual(s.of("TOOL_END").map((e) => e.tool_name), ["unknown", "unknown"]);
      assert.deepEqual(s.of("TOOL_START").map((e) => e.tool_name), ["unknown", "unknown"]);
    }));

  test("an LLM call inside a tool is a child of the tool span", () =>
    withServer(async (s) => {
      const run = makeKivviq(s).startRun("a");
      await run.withTool("planner", async () => {
        await sleep(2); // cross an await: the context must survive it
        run.recordLlmCall({ provider: "openai", model: "gpt-4o", startedAt: Date.now() });
      });
      run.recordLlmCall({ provider: "openai", model: "gpt-4o", startedAt: Date.now() }); // outside: under the root
      await run.end();
      const toolSpan = s.of("TOOL_START")[0].span_id;
      const reqs = s.of("LLM_REQUEST");
      assert.equal(reqs[0].parent_span_id, toolSpan);
      assert.equal(reqs[1].parent_span_id, run.rootSpanId);
    }));

  test("tools nest: the inner tool is a child of the outer tool", () =>
    withServer(async (s) => {
      const run = makeKivviq(s).startRun("a");
      await run.withTool("outer", async () => {
        await run.withTool("inner", async () => { await sleep(1); });
        run.retry(1, new Error("x")); // retry after the inner tool: back under the outer span
      });
      await run.end();
      const outer = s.of("TOOL_START").find((e) => e.tool_name === "outer")!;
      const inner = s.of("TOOL_START").find((e) => e.tool_name === "inner")!;
      assert.equal(inner.parent_span_id, outer.span_id);
      assert.equal(outer.parent_span_id, run.rootSpanId);
      assert.equal(s.of("RETRY")[0].span_id, outer.span_id);
    }));

  test("concurrent tools in one run are siblings, and interleaved runs never cross", () =>
    withServer(async (s) => {
      const k = makeKivviq(s);
      const a = k.startRun("run-a"), b = k.startRun("run-b");
      const work = (run: Run, name: string, ms: number) =>
        run.withTool(name, async () => {
          await sleep(ms);
          run.recordLlmCall({ provider: "openai", model: "gpt-4o", startedAt: Date.now() });
        });
      await Promise.all([work(a, "a1", 12), work(a, "a2", 3), work(b, "b1", 6)]);
      // A tool of run B called inside a tool of run A hangs under B's root, not A's tool.
      await a.withTool("a3", async () => { await b.withTool("b2", async () => {}); });
      await Promise.all([a.end(), b.end()]);
      const spanOf = (run: Run, name: string) => s.of("TOOL_START").find((e) => e.run_id === run.runId && e.tool_name === name)!;
      for (const [run, names] of [[a, ["a1", "a2", "a3"]], [b, ["b1", "b2"]]] as const) {
        for (const n of names) assert.equal(spanOf(run, n).parent_span_id, run.rootSpanId, n);
      }
      for (const run of [a, b]) {
        for (const req of s.of("LLM_REQUEST").filter((e) => e.run_id === run.runId)) {
          const parent = s.of("TOOL_START").find((t) => t.span_id === req.parent_span_id)!;
          assert.equal(parent.run_id, run.runId);
        }
      }
    }));
});

describe("LLM calls", () => {
  test("success records a request/response pair sharing a span", () =>
    withServer(async (s) => {
      const run = makeKivviq(s).startRun("a");
      run.recordLlmCall({
        provider: "anthropic", model: "claude-sonnet-4-5-20250929", startedAt: Date.now() - 50, startedPerf: performance.now() - 50,
        tokensIn: 10, tokensOut: 5, stopReason: "end_turn", toolsAvailableCount: 3, toolCallsRequestedCount: 1,
      });
      await run.end();
      const req = s.of("LLM_REQUEST")[0], res = s.of("LLM_RESPONSE")[0];
      assert.equal(req.span_id, res.span_id);
      assert.equal(req.provider, "anthropic");
      assert.equal(req.operation, "chat");
      assert.equal(req.tools_available_count, 3);
      assert.equal(res.tokens_total, 15);
      assert.equal(res.stop_reason, "stop");
      assert.equal(res.status, "success");
      assert.equal(res.tool_calls_requested_count, 1);
      assert.ok((res.duration_ms as number) >= 45);
      assert.ok((req.timestamp as string) <= (res.timestamp as string));
      assertValidBatch(s.events());
    }));

  test("tokens_total sums what is known; bad token values are dropped", () =>
    withServer(async (s) => {
      const run = makeKivviq(s).startRun("a");
      run.recordLlmCall({ provider: "openai", model: "m", startedAt: Date.now(), tokensIn: 4 });
      run.recordLlmCall({ provider: "openai", model: "m", startedAt: Date.now(), tokensIn: -1, tokensOut: "9" });
      run.recordLlmCall({ provider: "openai", model: "m", startedAt: Date.now(), tokensIn: 2.5, tokensOut: 1e12 });
      await run.end();
      const [a, b, c] = s.of("LLM_RESPONSE");
      assert.equal(a.tokens_total, 4);
      for (const e of [b, c]) for (const k of ["tokens_in", "tokens_out", "tokens_total"]) assert.equal(k in e, false, k);
    }));

  test("failure records an error response and an ERROR event", () =>
    withServer(async (s) => {
      class RateLimitError extends Error { status = 429; }
      const run = makeKivviq(s).startRun("a");
      run.recordLlmCall({ provider: "openai", model: "gpt-4o", startedAt: Date.now(), error: new RateLimitError(CANARIES.prompt) });
      await run.end("error");
      const res = s.of("LLM_RESPONSE")[0];
      assert.equal(res.status, "error");
      assert.equal(res.error_category, "rate_limit");
      assert.equal(res.error_code, "429");
      assert.equal(s.of("ERROR").length, 1);
      assert.equal(s.of("AGENT_END")[0].error_category, "rate_limit");
      assert.ok(!s.raw().includes(CANARIES.prompt));
    }));

  test("a failed call with no thrown value (failed: true) is still an error", () =>
    withServer(async (s) => {
      const run = makeKivviq(s).startRun("a");
      run.recordLlmCall({ provider: "openai", model: "gpt-4o", startedAt: Date.now(), error: undefined, failed: true });
      await run.end();
      assert.equal(s.of("LLM_RESPONSE")[0].status, "error");
      assert.equal(s.of("LLM_RESPONSE")[0].error_category, "provider_error");
    }));

  test("a bad model name is 'unknown' and an unknown provider is 'other'", () =>
    withServer(async (s) => {
      const run = makeKivviq(s).startRun("a");
      run.recordLlmCall({ provider: CANARIES.label, model: CANARIES.label, startedAt: Date.now() });
      await run.end();
      const req = s.of("LLM_REQUEST")[0];
      assert.equal(req.model, "unknown");
      assert.equal(req.provider, "other");
    }));

  test("never throws on garbage input", () =>
    withServer(async (s) => {
      const run = makeKivviq(s).startRun("a");
      assert.doesNotThrow(() => run.recordLlmCall({ provider: {} as any, model: {} as any, startedAt: "x" as any, startedPerf: "y" as any, tokensIn: {} as any, stopReason: Symbol("s") as any, operation: "banana" as any }));
      assert.doesNotThrow(() => run.recordLlmCall(undefined as any));
      assert.equal(await run.end(), true);
    }));

  test("a clock that went backwards gives duration 0, not a dropped event", () =>
    withServer(async (s) => {
      const run = makeKivviq(s).startRun("a");
      run.recordLlmCall({ provider: "openai", model: "m", startedAt: Date.now() + 10_000, startedPerf: performance.now() + 10_000 });
      await run.end();
      assert.equal(s.of("LLM_RESPONSE")[0].duration_ms, 0);
    }));
});

describe("retry", () => {
  test("retry event", () =>
    withServer(async (s) => {
      class TimeoutError extends Error {}
      const run = makeKivviq(s).startRun("a");
      assert.equal(run.retry(2, new TimeoutError(CANARIES.exception), 250), true);
      run.retry(1);
      assert.equal(run.retry(0), false); // attempt must be >= 1: dropped, not thrown
      await run.end();
      const [first, second] = s.of("RETRY");
      assert.equal(first.attempt, 2);
      assert.equal(first.reason_category, "timeout");
      assert.equal(first.delay_ms, 250);
      assert.equal(second.reason_category, "unknown");
      assert.equal(s.of("RETRY").length, 2);
      assertValidBatch(s.events());
    }));
});

describe("batching", () => {
  test("flushes in the background when the buffer reaches the threshold", () =>
    withServer(async (s) => {
      const run = makeKivviq(s).startRun("a");
      for (let i = 0; i < FLUSH_AT_EVENTS; i++) run.retry(1);
      for (let i = 0; i < 100 && s.seen.length === 0; i++) await sleep(5);
      assert.ok(s.seen.length >= 1, "background flush happened before end()");
      await run.end();
      assert.equal(s.events().length, FLUSH_AT_EVENTS + 2); // AGENT_START + retries + AGENT_END, none lost or repeated
      assert.equal(new Set(s.events().map((e) => e.event_id)).size, s.events().length);
      for (const req of s.seen) assert.ok(req.body.events.length <= 100);
    }));

  test("a huge run is sent in several batches, none over the limits", () =>
    withServer(async (s) => {
      const run = makeKivviq(s).startRun("a");
      for (let i = 0; i < 1000; i++) run.retry(1);
      assert.equal(await run.end(), true);
      assert.equal(s.events().length, 1002);
      for (const req of s.seen) {
        assert.ok(req.body.events.length <= 100);
        assert.ok(Buffer.byteLength(req.raw) < 64 * 1024);
      }
    }));

  test("end() reports false if a background batch was lost, even when the final one is accepted", async () => {
    const s = await startServer([500, 500]); // the first batch fails twice (initial + the one retry)
    try {
      const run = makeKivviq(s).startRun("a");
      for (let i = 0; i < FLUSH_AT_EVENTS; i++) run.retry(1);
      assert.equal(await run.end(), false);
    } finally {
      await s.close();
    }
  });

  test("flush() on an empty buffer sends nothing", () =>
    withServer(async (s) => {
      const run = makeKivviq(s).startRun("a");
      await run.flush();
      assert.equal(await run.flush(), true);
      assert.equal(s.seen.length, 1); // AGENT_START went out once
      assert.equal(s.events().length, 1);
    }));
});
