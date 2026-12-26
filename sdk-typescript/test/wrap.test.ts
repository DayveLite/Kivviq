import test, { describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { Kivviq, providerFromBaseUrl, wrapAnthropic, wrapGemini, wrapOpenAI } from "../src";
import { assertValidBatch, CANARIES, captureLogs, makeKivviq, resetState, withServer } from "./helpers";

beforeEach(() => resetState());

/**
 * An object whose property reads are recorded. Reading anything outside `allowed` throws, so the wrapper
 * (which must swallow its own failures) cannot hide a forbidden read: the test also checks the read log.
 */
function spy<T extends object>(target: T, allowed: string[], log: string[]): T {
  return new Proxy(target, {
    get(t, key, recv) {
      if (key === "then") return undefined; // Promise machinery probing an awaited value, not the SDK
      if (typeof key === "string") {
        log.push(key);
        if (!allowed.includes(key)) throw new Error(`forbidden read of '${key}'`);
      }
      return Reflect.get(t, key, recv);
    },
  });
}

describe("metadata-only reads", () => {
  test("Anthropic: reads only model, tools, content block types, usage and stop_reason", () =>
    withServer(async (s) => {
      const reads: string[] = [];
      const text = spy({ type: "text", text: CANARIES.response }, ["type"], reads);
      const tool1 = spy({ type: "tool_use", name: "lookup", input: { q: CANARIES.tool_arg } }, ["type"], reads);
      const response = spy({
        model: "claude-sonnet-5-5", content: [text, tool1, tool1], usage: { input_tokens: 21, output_tokens: 8 }, stop_reason: "tool_use",
      }, ["model", "content", "usage", "stop_reason"], reads);
      const request = spy({ model: "claude-sonnet-5-5", system: CANARIES.system, messages: [{ role: "user", content: CANARIES.prompt }], tools: [{ name: "a" }, { name: "b" }], max_tokens: 5 },
        ["model", "tools"], reads);
      const client = wrapAnthropic({ messages: { create: async (_a: unknown) => response } });
      const k = makeKivviq(s);
      const out = await k.trace("a", () => client.messages.create(request as any))();
      assert.equal(out, response); // the developer's own response object, untouched
      assert.ok(!reads.some((r) => ["system", "messages", "text", "input", "name"].includes(r)), reads.join());
      const req = s.of("LLM_REQUEST")[0], res = s.of("LLM_RESPONSE")[0];
      assert.equal(req.provider, "anthropic");
      assert.equal(req.model, "claude-sonnet-5-5");
      assert.equal(req.tools_available_count, 2);
      assert.equal(res.tokens_in, 21);
      assert.equal(res.tokens_out, 8);
      assert.equal(res.tokens_total, 29);
      assert.equal(res.stop_reason, "tool_use");
      assert.equal(res.tool_calls_requested_count, 2);
      assertValidBatch(s.events());
    }));

  test("OpenAI: reads only model, tools, choices[0].finish_reason, the tool_calls list and usage", () =>
    withServer(async (s) => {
      const reads: string[] = [];
      const message = spy({ role: "assistant", content: CANARIES.response, tool_calls: [{ function: { arguments: CANARIES.tool_arg } }] }, ["tool_calls"], reads);
      const choice = spy({ message, finish_reason: "tool_calls" }, ["message", "finish_reason"], reads);
      const response = spy({ model: "gpt-4o-2024-08-06", choices: [choice], usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } },
        ["model", "choices", "usage"], reads);
      const request = spy({ model: "gpt-4o", messages: [{ role: "user", content: CANARIES.prompt }], tools: [{}] }, ["model", "tools"], reads);
      const client = wrapOpenAI({ chat: { completions: { create: async (_a: unknown) => response } } });
      await makeKivviq(s).trace("a", () => client.chat.completions.create(request as any))();
      assert.ok(!reads.some((r) => ["messages", "content", "arguments", "function"].includes(r)), reads.join());
      const res = s.of("LLM_RESPONSE")[0];
      assert.equal(s.of("LLM_REQUEST")[0].model, "gpt-4o-2024-08-06");
      assert.equal(s.of("LLM_REQUEST")[0].tools_available_count, 1);
      assert.equal(res.stop_reason, "tool_use");
      assert.equal(res.tool_calls_requested_count, 1);
      assert.equal(res.tokens_total, 150);
    }));

  test("Gemini: reads only model, config.tools, usageMetadata, candidates[0].finishReason, functionCalls", () =>
    withServer(async (s) => {
      const reads: string[] = [];
      const response = spy({
        text: CANARIES.response, modelVersion: "gemini-2.0-flash", functionCalls: [{ name: "t", args: { q: CANARIES.tool_arg } }],
        usageMetadata: { promptTokenCount: 9, candidatesTokenCount: 3 }, candidates: [spy({ finishReason: "MAX_TOKENS", content: { parts: [{ text: CANARIES.response }] } }, ["finishReason"], reads)],
      }, ["modelVersion", "functionCalls", "usageMetadata", "candidates"], reads);
      const request = spy({ model: "gemini-2.0-flash", contents: CANARIES.prompt, config: spy({ systemInstruction: CANARIES.system, tools: [{}, {}] }, ["tools"], reads) }, ["model", "config"], reads);
      const client = wrapGemini({ models: { generateContent: async (_a: unknown) => response } });
      await makeKivviq(s).trace("a", () => client.models.generateContent(request as any))();
      assert.ok(!reads.some((r) => ["text", "contents", "systemInstruction", "content", "parts", "args"].includes(r)), reads.join());
      const res = s.of("LLM_RESPONSE")[0];
      assert.equal(s.of("LLM_REQUEST")[0].provider, "gemini");
      assert.equal(s.of("LLM_REQUEST")[0].tools_available_count, 2);
      assert.equal(res.tokens_total, 12);
      assert.equal(res.stop_reason, "length");
      assert.equal(res.tool_calls_requested_count, 1);
    }));
});

describe("behaviour", () => {
  test("a provider error is recorded by category and re-thrown as the same object", () =>
    withServer(async (s) => {
      class RateLimitError extends Error { status = 429; }
      const boom = new RateLimitError(CANARIES.exception);
      const c = wrapOpenAI({ chat: { completions: { create: async (_a?: unknown) => { throw boom; } } } });
      await assert.rejects(makeKivviq(s).trace("a", () => c.chat.completions.create({ model: "m", messages: [] }))(), (e) => e === boom);
      const res = s.of("LLM_RESPONSE")[0];
      assert.equal(res.status, "error");
      assert.equal(res.error_category, "rate_limit");
      assert.equal(res.error_code, "429");
      assert.equal(s.of("AGENT_END")[0].status, "error");
      assert.ok(!s.raw().includes(CANARIES.exception));
    }));

  test("calls outside a run are passed through untouched and record nothing", async () => {
    const c = wrapGemini({ models: { generateContent: async (_a?: unknown) => ({ text: "ok" }) } });
    const r: any = await c.models.generateContent({ model: "g", contents: "hi" });
    assert.equal(r.text, "ok");
  });

  test("wrapping twice records the call once", () =>
    withServer(async (s) => {
      const c = wrapOpenAI(wrapOpenAI({ chat: { completions: { create: async (_a?: unknown) => ({ model: "m", choices: [] }) } } }));
      await makeKivviq(s).trace("a", () => c.chat.completions.create({ model: "m", messages: [] }))();
      assert.equal(s.of("LLM_REQUEST").length, 1);
    }));

  test("a response of an unexpected shape (a stream, null, a number) does not break the call", () =>
    withServer(async (s) => {
      for (const weird of [null, undefined, 5, "text", [], { choices: "no", usage: 7 }, (async function* () { yield 1; })()]) {
        const c = wrapOpenAI({ chat: { completions: { create: async (_a?: unknown) => weird } } });
        const out = await makeKivviq(s).trace("a", () => c.chat.completions.create({ model: "m", messages: [] }))();
        assert.equal(out, weird);
      }
      assert.equal(s.of("LLM_RESPONSE").length, 7);
    }));

  test("a client without the method is returned unchanged", () => {
    const c = { nothing: true };
    assert.equal(wrapAnthropic(c), c);
    assert.equal(wrapOpenAI(undefined), undefined);
  });

  test("a throwing getter in the response cannot break the call or telemetry", () =>
    withServer(async (s) => {
      const response = { get usage(): never { throw new Error(CANARIES.exception); }, model: "gpt-4o" };
      const c = wrapOpenAI({ chat: { completions: { create: async (_a?: unknown) => response } } });
      assert.equal(await makeKivviq(s).trace("a", () => c.chat.completions.create({ model: "m", messages: [] }))(), response);
      assert.ok(!s.raw().includes(CANARIES.exception));
    }));

  test("the model name from the request is used when the response has none; both must be plain labels", () =>
    withServer(async (s) => {
      const c = wrapOpenAI({ chat: { completions: { create: async (_a?: unknown) => ({ choices: [] }) } } });
      await makeKivviq(s).trace("a", async () => {
        await c.chat.completions.create({ model: "my-fine-tune", messages: [] });
        await c.chat.completions.create({ model: CANARIES.label, messages: [] });
      })();
      assert.deepEqual(s.of("LLM_REQUEST").map((e) => e.model), ["my-fine-tune", "unknown"]);
    }));

  test("calls made inside a tool are children of the tool span", () =>
    withServer(async (s) => {
      const c = wrapOpenAI({ chat: { completions: { create: async (_a?: unknown) => ({ model: "m", choices: [] }) } } });
      const k = makeKivviq(s);
      await k.trace("a", async () => {
        await Kivviq.currentRun()!.withTool("planner", async () => { await c.chat.completions.create({ model: "m", messages: [] }); });
      })();
      assert.equal(s.of("LLM_REQUEST")[0].parent_span_id, s.of("TOOL_START")[0].span_id);
    }));

  test("providers are labelled by their address", () =>
    withServer(async (s) => {
      assert.equal(providerFromBaseUrl("https://api.deepseek.com/v1"), "deepseek");
      assert.equal(providerFromBaseUrl("http://localhost:11434/v1"), "ollama");
      assert.equal(providerFromBaseUrl("https://api.openai.com/v1"), "openai");
      assert.equal(providerFromBaseUrl("https://x.openai.azure.com/openai"), "azure_openai");
      assert.equal(providerFromBaseUrl(undefined), "openai");
      assert.equal(providerFromBaseUrl("https://constructor/v1"), "openai");
      assert.equal(providerFromBaseUrl("https://api.groq.com/openai/v1"), "groq");

      const c: any = wrapOpenAI({ baseURL: "https://api.groq.com/openai/v1", chat: { completions: { create: async (_a?: unknown) => ({ model: "llama", choices: [] }) } } });
      await makeKivviq(s).trace("a", () => c.chat.completions.create({ model: "llama", messages: [] }))();
      assert.equal(s.of("LLM_REQUEST")[0].provider, "groq");
    }));

  test("telemetry problems in the wrapper are silent by default", async () =>
    withServer(async (s) => {
      const c = wrapOpenAI({ chat: { completions: { create: async (_a?: unknown) => ({ get usage(): never { throw new Error("x"); } }) } } });
      const { text } = await captureLogs(() => makeKivviq(s).trace("a", () => c.chat.completions.create({ model: "m", messages: [] }))());
      assert.equal(text, "");
    }));
});
