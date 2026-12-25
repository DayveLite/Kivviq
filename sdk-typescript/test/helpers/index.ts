/** Shared test helpers: canaries, a real local HTTP server, log capture and a schema validator. */
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import { Kivviq, type KivviqOptions } from "../../src";
import { _setDefaultClient } from "../../src/client";
import { _resetWarned } from "../../src/logger";
import type { TelemetryEvent } from "../../src/event";

/** Unique strings that stand in for private customer content. Seen anywhere = test fails. */
export const CANARIES = {
  prompt: "CANARY-PROMPT-7f3a91",
  system: "CANARY-SYSTEM-2b8c44",
  response: "CANARY-RESPONSE-91d0e5",
  tool_arg: "CANARY-TOOLARG-5a6f12",
  tool_result: "CANARY-TOOLRESULT-c3e870",
  exception: "CANARY-EXCEPTION-48b2d9",
  email: "jane.doe.CANARY@example.com",
  label: "CANARY customer Jane Doe",
} as const;

export function sdkRoot(): string {
  return process.env.KIVVIQ_SDK_ROOT ?? path.resolve(__dirname, "..", "..", "..");
}

export function readSchema(): any {
  return JSON.parse(fs.readFileSync(path.join(sdkRoot(), "..", "schemas", "telemetry-v1.schema.json"), "utf8"));
}

// ── A real HTTP server that records the exact bytes it receives ─────────────

export type Reply = number | "drop" | "hang";

export interface Seen {
  method: string | undefined;
  path: string | undefined;
  headers: http.IncomingHttpHeaders;
  raw: string;
  body: any;
}

export interface TestServer {
  url: string;
  seen: Seen[];
  /** Every request body, concatenated: the bytes that left the application. */
  raw(): string;
  events(): TelemetryEvent[];
  types(): string[];
  of(type: string): TelemetryEvent[];
  close(): Promise<void>;
}

/** `replies` are consumed one per request; after they run out every request gets 200. */
export async function startServer(replies: Reply[] = []): Promise<TestServer> {
  const seen: Seen[] = [];
  const queue = [...replies];
  const srv = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      let body: unknown;
      try {
        body = JSON.parse(raw);
      } catch {
        body = undefined;
      }
      seen.push({ method: req.method, path: req.url, headers: req.headers, raw, body });
      const reply = queue.length ? queue.shift()! : 200;
      if (reply === "drop") return void req.socket.destroy();
      if (reply === "hang") return; // never answers
      res.writeHead(reply, { "Content-Type": "application/json" });
      res.end(JSON.stringify(reply === 200 ? { accepted: 1 } : { detail: "refused" }));
    });
  });
  await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  const events = () => seen.flatMap((s) => (s.body?.events ?? []) as TelemetryEvent[]);
  return {
    url,
    seen,
    raw: () => seen.map((s) => s.raw).join("\n"),
    events,
    types: () => events().map((e) => e.type),
    of: (type) => events().filter((e) => e.type === type),
    close: () =>
      new Promise<void>((resolve) => {
        srv.closeAllConnections();
        srv.close(() => resolve());
      }),
  };
}

export function makeKivviq(server: { url: string }, opts: KivviqOptions = {}): Kivviq {
  return new Kivviq({ apiKey: "kvq_test_key", backendUrl: server.url, retryDelayMs: 5, timeoutMs: 2000, ...opts });
}

/** Run `body` against a fresh server and always shut it down. */
export async function withServer<T>(body: (s: TestServer) => Promise<T>, replies: Reply[] = []): Promise<T> {
  const s = await startServer(replies);
  try {
    return await body(s);
  } finally {
    await s.close();
  }
}

/** Reset module state so tests do not leak into each other. */
export function resetState(): void {
  _setDefaultClient(undefined);
  _resetWarned();
}

// ── Log capture: everything the SDK (or anything else) prints while `fn` runs ──

type Level = "log" | "info" | "debug" | "warn" | "error";

export async function captureLogs<T>(fn: () => Promise<T> | T, opts: { debug?: boolean } = {}): Promise<{ result: T; text: string }> {
  const lines: string[] = [];
  const consoleMethods: Level[] = ["log", "info", "debug", "warn", "error"];
  const saved = consoleMethods.map((m) => [m, console[m]] as const);
  const savedWrite = process.stderr.write;
  const savedEnv = process.env.KIVVIQ_LOG;
  for (const m of consoleMethods) {
    console[m] = (...args: unknown[]) => void lines.push(args.map((a) => (typeof a === "string" ? a : safeInspect(a))).join(" "));
  }
  process.stderr.write = ((chunk: unknown) => {
    lines.push(String(chunk));
    return true;
  }) as typeof process.stderr.write;
  if (opts.debug) process.env.KIVVIQ_LOG = "debug";
  try {
    const result = await fn();
    return { result, text: lines.join("\n") };
  } finally {
    for (const [m, f] of saved) console[m] = f;
    process.stderr.write = savedWrite;
    if (savedEnv === undefined) delete process.env.KIVVIQ_LOG;
    else process.env.KIVVIQ_LOG = savedEnv;
  }
}

function safeInspect(v: unknown): string {
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return Object.prototype.toString.call(v);
  }
}

/** Assert no canary appears in `haystack`. */
export function assertNoCanaries(haystack: string, canaries: Record<string, string> = CANARIES): void {
  for (const [name, value] of Object.entries(canaries)) {
    if (haystack.includes(value)) throw new Error(`canary '${name}' leaked`);
  }
}

// ── A small JSON Schema validator: exactly the keywords telemetry-v1 uses ──

export function validateAgainst(schema: any, value: unknown): string[] {
  const errors: string[] = [];
  const resolve = (ref: string): any => ref.replace(/^#\//, "").split("/").reduce((o: any, k) => o[k], schema);

  const check = (s: any, v: any, at: string): boolean => {
    const before = errors.length;
    const fail = (msg: string) => void errors.push(`${at}: ${msg}`);
    if (s.$ref) return check(resolve(s.$ref), v, at);
    if ("const" in s && v !== s.const) fail("const");
    if (s.enum && !s.enum.includes(v)) fail("enum");
    switch (s.type) {
      case "object":
        if (typeof v !== "object" || v === null || Array.isArray(v)) return fail("not an object"), false;
        break;
      case "array":
        if (!Array.isArray(v)) return fail("not an array"), false;
        break;
      case "string":
        if (typeof v !== "string") return fail("not a string"), false;
        break;
      case "integer":
        if (typeof v !== "number" || !Number.isInteger(v)) return fail("not an integer"), false;
        break;
      case "boolean":
        if (typeof v !== "boolean") return fail("not a boolean"), false;
        break;
    }
    if (typeof v === "string" && s.pattern && !new RegExp(s.pattern).test(v)) fail("pattern " + s.pattern);
    if (typeof v === "number") {
      if (s.minimum !== undefined && v < s.minimum) fail("below minimum");
      if (s.maximum !== undefined && v > s.maximum) fail("above maximum");
    }
    if (Array.isArray(v)) {
      if (s.minItems !== undefined && v.length < s.minItems) fail("too few items");
      if (s.maxItems !== undefined && v.length > s.maxItems) fail("too many items");
      if (s.items) v.forEach((item, i) => check(s.items, item, `${at}[${i}]`));
    }
    if (s.type === "object" || s.properties) {
      for (const r of s.required ?? []) if (!(r in v)) fail("missing " + r);
      for (const k of Object.keys(v)) {
        if (s.properties && k in s.properties) check(s.properties[k], v[k], `${at}.${k}`);
        else if (s.additionalProperties === false) fail("unknown field " + k);
      }
    }
    if (s.not && validateSub(s.not, v)) fail("matches a forbidden pattern");
    if (s.anyOf && !s.anyOf.some((o: any) => validateSub(o, v))) fail("anyOf");
    if (s.oneOf) {
      const n = s.oneOf.filter((o: any) => validateSub(o, v)).length;
      if (n !== 1) fail(`oneOf matched ${n}`);
    }
    return errors.length === before;
  };
  const validateSub = (s: any, v: unknown): boolean => {
    const saved = errors.length;
    const ok = check(s, v, "");
    errors.length = saved;
    return ok;
  };
  check(schema, value, "$");
  return errors;
}

export function assertValidBatch(events: unknown[]): void {
  const errors = validateAgainst(readSchema(), { schema_version: 1, events });
  if (errors.length) throw new Error("schema: " + errors.slice(0, 5).join("; "));
}

/**
 * Remove comments so the static guard looks at code only. Understands '...', "..." and `...`
 * strings so a "//" inside a URL string is not mistaken for a comment.
 */
export function stripComments(src: string): string {
  let out = "";
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === "/" && n === "/") {
      while (i < src.length && src[i] !== "\n") i++;
    } else if (c === "/" && n === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) {
        if (src[i] === "\n") out += "\n";
        i++;
      }
      i += 2;
    } else if (c === '"' || c === "'" || c === "`") {
      const quote = c;
      out += c;
      i++;
      while (i < src.length && src[i] !== quote) {
        if (src[i] === "\\") {
          out += src[i++];
        }
        out += src[i++];
      }
      out += quote;
      i++;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}
