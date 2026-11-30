import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { AddressInfo } from "node:net";
import { Kivviq, wrapAnthropic, wrapOpenAI, wrapGemini, providerFromBaseUrl } from "../src";

type Seen = { method: string; url: string; auth: string; body: any };

async function server() {
  const seen: Seen[] = [];
  const srv = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      seen.push({ method: req.method!, url: req.url!, auth: String(req.headers.authorization), body: JSON.parse(raw || "{}") });
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(req.method === "POST" && req.url === "/api/v1/runs" ? { id: "run-1" } : { ok: true }));
    });
  });
  await new Promise<void>((r) => srv.listen(0, r));
  const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  return { seen, url, close: () => srv.close() };
}

test("trace creates a run, records an Anthropic call, ends success", async () => {
  const s = await server();
  const k = new Kivviq({ apiKey: "kvq_x", backendUrl: s.url });
  const client = wrapAnthropic({
    messages: {
      create: async (_a?: any) => ({
        content: [{ type: "text", text: "hi" }, { type: "tool_use", id: "t1", name: "lookup", input: { id: 1 } }],
        usage: { input_tokens: 5, output_tokens: 2 }, stop_reason: "tool_use",
      }),
    },
  });
  const agent = k.trace("support-agent", async () =>
    client.messages.create({ model: "claude-test", system: "Be brief", messages: [{ role: "user", content: "yo" }] }));
  const out: any = await agent();
  assert.equal(out.content[0].text, "hi"); // developer gets the original response
  const ev = s.seen.find((x) => x.url.endsWith("/events"))!;
  assert.equal(ev.auth, "Bearer kvq_x");
  assert.equal(ev.body.type, "LLM_CALL");
  assert.equal(ev.body.payload.tokens_total, 7);
  assert.equal(ev.body.payload.tool_calls_requested[0].name, "lookup");
  assert.equal(s.seen.at(-1)!.body.status, "success");
  s.close();
});

test("provider error is recorded and re-thrown; run ends as error", async () => {
  const s = await server();
  const k = new Kivviq({ apiKey: "kvq_x", backendUrl: s.url });
  const c = wrapOpenAI({ chat: { completions: { create: async (_a?: any) => { throw new Error("rate limited"); } } } });
  await assert.rejects(k.trace("a", async () => c.chat.completions.create({ model: "m", messages: [] }))(), /rate limited/);
  const llm = s.seen.find((x) => x.body.type === "LLM_CALL")!;
  assert.equal(llm.body.payload.error.message, "rate limited");
  assert.equal(s.seen.at(-1)!.body.status, "error");
  s.close();
});

test("backend down never breaks the agent", async () => {
  const errors: unknown[] = [];
  const k = new Kivviq({ apiKey: "k", backendUrl: "http://127.0.0.1:1", onError: (e) => errors.push(e) });
  const out = await k.trace("a", async () => 42)();
  assert.equal(out, 42);
  assert.ok(errors.length > 0);
});

test("missing key throws at construction", () => {
  delete process.env.KIVVIQ_API_KEY;
  assert.throws(() => new Kivviq({}), /apiKey/);
});

test("calls outside a run are passed through untouched", async () => {
  const c = wrapGemini({ models: { generateContent: async (_a?: any) => ({ text: "ok" }) } });
  const r: any = await c.models.generateContent({ model: "g", contents: "hi" });
  assert.equal(r.text, "ok");
});

test("gemini call is normalized", async () => {
  const s = await server();
  const k = new Kivviq({ apiKey: "k", backendUrl: s.url });
  const c = wrapGemini({ models: { generateContent: async (_a?: any) => ({
    text: "shipped", modelVersion: "gem-1", usageMetadata: { promptTokenCount: 9, candidatesTokenCount: 3 },
    functionCalls: [{ name: "lookup", args: { id: 1 } }],
  }) } });
  await k.trace("a", async () => c.models.generateContent({ model: "gem-1", contents: "where?" }))();
  const p = s.seen.find((x) => x.body.type === "LLM_CALL")!.body.payload;
  assert.equal(p.provider, "gemini");
  assert.equal(p.tokens_total, 12);
  assert.deepEqual(p.messages, [{ role: "user", content: "where?" }]);
  s.close();
});

test("log() uses an event type the backend accepts", async () => {
  const s = await server();
  const k = new Kivviq({ apiKey: "k", backendUrl: s.url });
  const run = await k.startRun("a");
  await run.log("hello");
  const ev = s.seen.find((x) => x.url.endsWith("/events"))!;
  assert.equal(ev.body.type, "USER_INPUT");
  assert.equal(ev.body.payload.message, "hello");
  s.close();
});

test("failed run records ERROR with fields the dashboard renders", async () => {
  const s = await server();
  const k = new Kivviq({ apiKey: "k", backendUrl: s.url });
  await assert.rejects(k.trace("a", async () => { throw new TypeError("boom"); })(), /boom/);
  const ev = s.seen.find((x) => x.body.type === "ERROR")!;
  assert.equal(ev.body.payload.error_type, "TypeError");
  assert.equal(ev.body.payload.message, "boom");
  s.close();
});

test("OpenAI-compatible services are labelled by their address", async () => {
  assert.equal(providerFromBaseUrl("https://api.deepseek.com/v1"), "deepseek");
  assert.equal(providerFromBaseUrl("http://localhost:11434/v1"), "ollama");
  assert.equal(providerFromBaseUrl("https://api.openai.com/v1"), "openai");
  assert.equal(providerFromBaseUrl(undefined), "openai");

  const s = await server();
  const k = new Kivviq({ apiKey: "k", backendUrl: s.url });
  const c: any = wrapOpenAI({ baseURL: "https://api.groq.com/openai/v1",
    chat: { completions: { create: async (_a?: any) => ({ model: "llama", choices: [{ message: { content: "ok" } }] }) } } });
  await k.trace("a", async () => c.chat.completions.create({ model: "llama", messages: [] }))();
  const ev = s.seen.find((x) => x.body.type === "LLM_CALL")!;
  assert.equal(ev.body.name, "groq/llama");
  assert.equal(ev.body.payload.provider, "groq");
  s.close();
});
