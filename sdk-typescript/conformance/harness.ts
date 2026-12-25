/**
 * TypeScript side of the cross-language conformance scenario.
 * See schemas/conformance/SCENARIO.md. Stdout carries only JSON lines.
 */
import { writeSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { Kivviq, wrapOpenAI } from "../src";

const CAN = JSON.parse(process.env.KIVVIQ_CANARIES ?? "{}") as Record<string, string>;
for (const key of ["prompt", "system", "response", "tool_arg", "tool_result", "exception", "email", "label"]) {
  if (!CAN[key]) throw new Error("KIVVIQ_CANARIES is missing " + key);
}

interface Captured {
  path: string | undefined;
  authorization: string | undefined;
  body: unknown;
}
const captured: Captured[] = [];

class ConformanceError extends Error {}
class ConformanceTimeoutError extends Error {}

async function main(): Promise<void> {
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      captured.push({ path: req.url, authorization: req.headers.authorization, body });
      const out = JSON.stringify({ accepted: Array.isArray(body.events) ? body.events.length : 0 });
      res.writeHead(200, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(out) });
      res.end(out);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;

  const kivviq = new Kivviq({ apiKey: "kvq_conformance", backendUrl: `http://127.0.0.1:${port}`, environment: "test" });

  // The API has no place for metadata, but old callers passed some. It must be ignored.
  const startRun = kivviq.startRun as unknown as (name: string, extra?: unknown) => ReturnType<Kivviq["startRun"]>;
  const run = startRun.call(kivviq, "conformance-agent", { prompt: CAN.prompt, label: CAN.label });

  // A fake OpenAI client whose response carries the canary text. Only counts may come out.
  const fakeOpenAI = wrapOpenAI({
    chat: {
      completions: {
        create: async (_args: unknown) => ({
          model: "gpt-4o",
          usage: { prompt_tokens: 11, completion_tokens: 7 },
          choices: [{ finish_reason: "stop", message: { role: "assistant", content: CAN.response + " " + CAN.system, tool_calls: [] } }],
        }),
      },
    },
  });

  const search = (_prompt: string, _arg: string) => CAN.tool_result;
  await run.withTool("search_tool", async () => {
    search(CAN.prompt, CAN.tool_arg);
    await fakeOpenAI.chat.completions.create({
      model: "gpt-4o",
      messages: [
        { role: "system", content: CAN.system },
        { role: "user", content: CAN.prompt },
      ],
    });
  });

  let err: unknown;
  try {
    run.withTool(CAN.email, () => {
      throw new ConformanceError(CAN.exception);
    });
  } catch (e) {
    err = e;
  }

  run.retry(1, new ConformanceTimeoutError(CAN.exception), 250);
  run.recordLlmCall({
    provider: "anthropic",
    model: "claude-sonnet-5-5",
    startedAt: Date.now(),
    startedPerf: performance.now(),
    error: new ConformanceTimeoutError(CAN.response),
  });
  await run.end("error", err);

  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));

  for (const req of captured) writeSync(1, JSON.stringify(req) + "\n");
}

main().then(
  () => process.exit(0),
  (e) => {
    process.stderr.write("conformance harness failed: " + (e instanceof Error ? e.name : "error") + "\n");
    process.exit(1);
  },
);
