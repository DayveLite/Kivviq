/**
 * Privacy: nothing a customer's end user said may reach Kivviq.
 *
 * Every test plants unique canary strings in prompts, system prompts, model replies, tool arguments, tool
 * results, exception messages and labels, runs a realistic traced agent against a real local HTTP server,
 * and then searches the bytes that arrived there and everything that was logged. One canary anywhere fails.
 */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { Kivviq, Run, tool, trace, wrapOpenAI, wrapAnthropic, wrapGemini } from "../src";
import { _setDefaultClient } from "../src/client";
import { assertNoCanaries, assertValidBatch, CANARIES, captureLogs, makeKivviq, resetState, withServer, type TestServer } from "./helpers";

beforeEach(() => resetState());

const C = CANARIES;

function fakeOpenAI(opts: { fail?: unknown } = {}) {
  return wrapOpenAI({
    baseURL: "https://api.openai.com/v1/",
    chat: {
      completions: {
        create: async (_args: unknown) => {
          if (opts.fail !== undefined) throw opts.fail;
          return {
            model: "gpt-4o-mini-2024-07-18",
            usage: { prompt_tokens: 100, completion_tokens: 50 },
            choices: [{
              finish_reason: "tool_calls",
              message: { content: C.response, tool_calls: [{ function: { name: "lookup", arguments: JSON.stringify({ q: C.tool_arg }) } }] },
            }],
          };
        },
      },
    },
  });
}

async function assertClean(s: TestServer, logs = "") {
  const wire = s.raw();
  assertNoCanaries(wire);
  assertNoCanaries(logs);
  assert.ok(wire.length > 0);
}

test("a realistic traced agent leaks nothing (wire and logs)", () =>
  withServer(async (s) => {
    const kivviq = makeKivviq(s, { environment: "production" });
    const llm = fakeOpenAI();
    const search = tool("web_search", async (_query: string) => "results about " + C.tool_result);

    const agent = kivviq.trace("support-agent", async (userMessage: string) => {
      await llm.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [{ role: "system", content: C.system }, { role: "user", content: userMessage }],
        tools: [{ type: "function", function: { name: "lookup", description: C.system } }],
      });
      await search(C.tool_arg);
      return C.response;
    });

    const { result, text } = await captureLogs(() => agent(C.prompt + " " + C.email), { debug: true });
    assert.equal(result, C.response); // the developer still gets their own value back
    assert.deepEqual(
      new Set(["AGENT_START", "LLM_REQUEST", "LLM_RESPONSE", "TOOL_START", "TOOL_END", "AGENT_END"].filter((t) => !s.types().includes(t))),
      new Set(),
    );
    assertValidBatch(s.events());
    await assertClean(s, text);
  }));

test("failures leak nothing: provider errors, tool errors, thrown strings, hostile error objects", () =>
  withServer(async (s) => {
    class ProviderError extends Error { status = 500; code = C.response; type = C.prompt; body = { error: { code: C.tool_arg, message: C.exception } }; }
    const llm = fakeOpenAI({ fail: new ProviderError(`${C.prompt} ${C.exception}`) });
    const lookup = tool("lookup", async (arg: string) => { throw new ValueErr(`${arg} ${C.exception}`); });
    class ValueErr extends Error {
      constructor(m: string) { super(m); this.cause = new Error(C.prompt); (this as any).args = [C.exception]; this.stack = `${C.exception}\n at ${C.email}`; }
    }
    const kivviq = makeKivviq(s);
    const agent = kivviq.trace("agent", async () => {
      await llm.chat.completions.create({ model: "gpt-4o-mini", messages: [{ role: "user", content: C.prompt }] }).catch(() => {});
      await lookup(C.tool_arg);
    });
    const { text } = await captureLogs(async () => {
      await assert.rejects(agent(), ValueErr);
    }, { debug: true });
    assert.equal(s.of("AGENT_END")[0].status, "error");
    assert.ok(s.of("ERROR").length >= 2);
    await assertClean(s, text);

    // and a thrown string, which is not an Error at all
    const s2 = await import("./helpers").then((h) => h.startServer());
    try {
      const k2 = makeKivviq(s2);
      await assert.rejects(k2.trace("agent", async () => { throw C.exception; })(), (e) => e === C.exception);
      await k2.flush();
      await assertClean(s2);
    } finally {
      await s2.close();
    }
  }));

test("private labels are replaced everywhere, and never logged", () =>
  withServer(async (s) => {
    const kivviq = makeKivviq(s, { environment: C.label });
    const { text } = await captureLogs(async () => {
      const run = kivviq.startRun(C.label);
      await run.withTool(C.email, async () => {});
      await run.withTool(C.label, async () => {});
      run.recordLlmCall({ provider: C.label, model: C.label, startedAt: Date.now() });
      run.recordLlmCall({ provider: C.email, model: C.email, startedAt: Date.now(), error: new Error(C.exception) });
      run.retry(1, new Error(C.exception));
      await run.end("error", new Error(C.exception));
    }, { debug: true });
    assert.equal(s.of("AGENT_START")[0].agent_name, "unknown");
    assert.deepEqual(s.of("TOOL_START").map((e) => e.tool_name), ["unknown", "unknown"]);
    await assertClean(s, text);
  }));

test("labels that are legal identifiers but look like private data are replaced too", () =>
  withServer(async (s) => {
    const sneaky = ["sk-abcdefghijklmnopqrstuvwx", "user_08012345678", "a".repeat(40), "550e8400-e29b-41d4-a716-446655440000", "eyJhbGciOiJIUzI1NiJ9abcdef"];
    const run = makeKivviq(s).startRun("a");
    for (const label of sneaky) await run.withTool(label, async () => {});
    await run.end();
    assert.deepEqual(new Set(s.of("TOOL_START").map((e) => e.tool_name)), new Set(["unknown"]));
    for (const label of sneaky) assert.ok(!s.raw().includes(label));
  }));

test("the old free-text APIs are gone and metadata passed by old callers is ignored", () =>
  withServer(async (s) => {
    const kivviq = makeKivviq(s);
    for (const name of ["log", "event", "metadata", "setMetadata", "addEvent", "logError"]) {
      assert.equal((Run.prototype as any)[name], undefined, "Run." + name);
      assert.equal((Kivviq.prototype as any)[name], undefined, "Kivviq." + name);
    }
    assert.equal((Kivviq as any).prototype._postEvent, undefined);
    assert.equal((Kivviq.prototype.startRun as Function).length, 1); // (name) only
    const old = kivviq.startRun as unknown as (n: string, meta: unknown) => Run;
    const run = old.call(kivviq, "support", { prompt: C.prompt, customer: C.email, nested: { x: C.system } });
    await (run as any).end("error", C.exception);
    assertNoCanaries(s.raw());
  }));

test("function arguments and return values of a traced function are never seen", () =>
  withServer(async (s) => {
    const kivviq = makeKivviq(s);
    const agent = kivviq.trace("agent", (a: string, b: { secret: string }) => ({ out: a + b.secret + C.response }));
    assert.deepEqual(agent(C.prompt, { secret: C.system }), { out: C.prompt + C.system + C.response });
    await kivviq.flush();
    assertNoCanaries(s.raw());
    assert.ok(s.types().includes("AGENT_END"));
  }));

test("async agents with sync and async tools leak nothing", () =>
  withServer(async (s) => {
    const kivviq = makeKivviq(s);
    const fetchIt = tool("fetch", async (_url: string) => C.tool_result);
    const syncTool = tool("sync_lookup", (_k: string) => C.tool_result);
    const agent = kivviq.trace("agent", async (_prompt: string) => {
      await fetchIt(C.tool_arg);
      syncTool(C.tool_arg);
      throw new RangeError(C.exception);
    });
    await assert.rejects(agent(C.prompt), RangeError);
    assertNoCanaries(s.raw());
    assert.deepEqual(s.of("TOOL_END").map((e) => e.status), ["success", "success"]);
  }));

test("the bytes on the wire are pure metadata: every string value is a safe kind", () =>
  withServer(async (s) => {
    const kivviq = makeKivviq(s, { environment: "production" });
    const llm = fakeOpenAI();
    const agent = kivviq.trace("agent", async () => {
      await llm.chat.completions.create({ model: "gpt-4o-mini", messages: [{ role: "user", content: C.prompt }] });
    });
    await agent();
    const safe = /^[A-Za-z0-9_.:/-]{1,64}$|^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;
    assert.ok(s.events().length > 0);
    for (const event of s.events()) {
      for (const [key, value] of Object.entries(event)) {
        if (typeof value === "string") assert.match(value, safe, key);
        else assert.ok(["number", "boolean"].includes(typeof value), `${key} is ${typeof value}`);
      }
    }
  }));

test("environment variables cannot smuggle text in either", () =>
  withServer(async (s) => {
    const saved = process.env.KIVVIQ_ENVIRONMENT;
    process.env.KIVVIQ_ENVIRONMENT = C.label;
    try {
      await new Kivviq({ apiKey: "kvq_x", backendUrl: s.url }).startRun("a").end();
    } finally {
      if (saved === undefined) delete process.env.KIVVIQ_ENVIRONMENT;
      else process.env.KIVVIQ_ENVIRONMENT = saved;
    }
    assertNoCanaries(s.raw());
    assert.equal("environment" in s.of("AGENT_START")[0], false);
  }));

test("standalone trace() and tool() leak nothing either", () =>
  withServer(async (s) => {
    _setDefaultClient(makeKivviq(s));
    const lookup = tool("lookup", async (_a: string) => C.tool_result);
    const agent = trace("agent", async (_p: string) => { await lookup(C.tool_arg); return C.response; });
    assert.equal(await agent(C.prompt), C.response);
    assertNoCanaries(s.raw());
    assert.ok(s.types().includes("TOOL_END"));
  }));

test("standalone trace() and tool() just run the function when there is no client or run", async () => {
  const savedKey = process.env.KIVVIQ_API_KEY;
  delete process.env.KIVVIQ_API_KEY;
  try {
    assert.equal(await trace("a", async (x: number) => x + 1)(1), 2);
    assert.equal(tool("t", (x: number) => x * 2)(4), 8);
  } finally {
    if (savedKey !== undefined) process.env.KIVVIQ_API_KEY = savedKey;
  }
});

test("every provider wrapper, run against canary-laden responses, leaks nothing", () =>
  withServer(async (s) => {
    const kivviq = makeKivviq(s);
    const anthropic = wrapAnthropic({ messages: { create: async (_a: unknown) => ({
      model: "claude-sonnet-5-5", content: [{ type: "text", text: C.response }, { type: "tool_use", name: "t", input: { q: C.tool_arg } }],
      usage: { input_tokens: 5, output_tokens: 6 }, stop_reason: "tool_use" }) } });
    const gemini = wrapGemini({ models: { generateContent: async (_a: unknown) => ({
      text: C.response, modelVersion: "gemini-2.0-flash", functionCalls: [{ name: "t", args: { q: C.tool_arg } }],
      usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 4 }, candidates: [{ finishReason: "STOP" }] }) } });
    const openai = fakeOpenAI();
    await kivviq.trace("agent", async () => {
      await anthropic.messages.create({ model: "claude-sonnet-5-5", system: C.system, messages: [{ role: "user", content: C.prompt }], tools: [{ name: "t" }] });
      await gemini.models.generateContent({ model: "gemini-2.0-flash", contents: C.prompt, config: { systemInstruction: C.system, tools: [{}] } });
      await openai.chat.completions.create({ model: "gpt-4o", messages: [{ role: "user", content: C.prompt }] });
    })();
    assert.equal(s.of("LLM_REQUEST").length, 3);
    assertNoCanaries(s.raw());
  }));
