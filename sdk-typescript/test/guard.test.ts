/**
 * Static guard: scans the SDK's own source for patterns that could carry customer content.
 * A change that trips it needs a human to look at it. (Comments are ignored; code is not.)
 */
import test, { describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { sdkRoot, stripComments } from "./helpers";

const srcDir = path.join(sdkRoot(), "src");
const files = fs.readdirSync(srcDir).filter((f) => f.endsWith(".ts")).sort();
const code = (f: string) => stripComments(fs.readFileSync(path.join(srcDir, f), "utf8"));

/** Names that hold private content. Neither `.name` reads nor "name" literals may appear in provider code. */
const CONTENT = "messages|message|system|systemInstruction|prompt|prompts|arguments|args|text|input|inputs|output|outputs|response|completion|payload|content|contents|parts|delta|body";
const quoted = new RegExp(`["'\`](${CONTENT})["'\`]`);
const dotted = new RegExp(`(?<!\\.)\\.(${CONTENT})\\b`); // a property read, not a `...spread`

/** Lines that name a container but only COUNT or TYPE-CHECK what is inside it. Editing one re-triggers the guard. */
const ALLOWED_LINES = new Map<string, string>([
  ['wrap.ts|return instrument(client, ["messages", "create"], {', "Anthropic: the NAME of the method to wrap (client.messages.create), not message content"],
  ['wrap.ts|const blocks = getField(r, "content");', "Anthropic: reads block types only, to count tool_use blocks"],
  ['wrap.ts|toolCallsRequestedCount: countItems(getField(getField(first, "message"), "tool_calls")),', "OpenAI: counts the tool_calls list, never its items"],
]);

export function scanProviderCode(file: string, source: string): string[] {
  const offenders: string[] = [];
  source.split("\n").forEach((line, i) => {
    const trimmed = line.trim();
    if (ALLOWED_LINES.has(`${file}|${trimmed}`)) return;
    if (quoted.test(line) || dotted.test(line)) offenders.push(`${file}:${i + 1}: ${trimmed}`);
  });
  return offenders;
}

describe("static guard over src/", () => {
  test("the provider wrappers never name a content field", () => {
    const offenders = ["wrap.ts", "normalize.ts"].flatMap((f) => scanProviderCode(f, code(f)));
    assert.deepEqual(offenders, []);
  });

  test("every allow-listed line still exists (a stale allow-list entry hides nothing)", () => {
    for (const key of ALLOWED_LINES.keys()) {
      const [file, line] = key.split("|");
      assert.ok(code(file).split("\n").some((l) => l.trim() === line), key);
    }
  });

  test("no source reads an exception's message, stack, cause or args", () => {
    const re = /((?<!\.)\.|\[\s*["'`])(message|stack|cause|args|arguments|stackTrace)\b|["'`](message|stack|cause|args|arguments)["'`]/;
    const offenders = files.flatMap((f) => code(f).split("\n").map((l, i) => (re.test(l) && !ALLOWED_LINES.has(`${f}|${l.trim()}`) ? `${f}:${i + 1}: ${l.trim()}` : "")).filter(Boolean));
    assert.deepEqual(offenders, []);
  });

  test("nothing writes to stdout or serialises values outside the transport", () => {
    const offenders: string[] = [];
    for (const f of files) {
      code(f).split("\n").forEach((l, i) => {
        if (/console\.(log|info|debug|dir|trace|table)\b|process\.stdout/.test(l)) offenders.push(`${f}:${i + 1}: console/stdout: ${l.trim()}`);
        if (/JSON\.stringify|util\.inspect|String\(\s*err|`\$\{\s*(err|error|e)\s*\}`/.test(l) && f !== "transport.ts") offenders.push(`${f}:${i + 1}: stringify: ${l.trim()}`);
        if (/\beval\s*\(|new Function\s*\(/.test(l)) offenders.push(`${f}:${i + 1}: eval`);
      });
    }
    assert.deepEqual(offenders, []);
  });

  test("the SDK has no runtime dependencies: only node: built-ins and its own files are imported", () => {
    const bad: string[] = [];
    for (const f of files) {
      for (const m of fs.readFileSync(path.join(srcDir, f), "utf8").matchAll(/from\s+["']([^"']+)["']/g)) {
        if (!m[1].startsWith("./") && !m[1].startsWith("node:")) bad.push(`${f}: ${m[1]}`);
      }
    }
    assert.deepEqual(bad, []);
    const pkg = JSON.parse(fs.readFileSync(path.join(sdkRoot(), "package.json"), "utf8"));
    assert.equal(pkg.dependencies, undefined);
  });

  test("the old content event types and APIs do not appear in src", () => {
    const re = /USER_INPUT|\bOUTPUT\b|LLM_CALL|TOOL_CALL|buildLlmPayload|clipMessages|system_prompt|error_message|errorMessage/;
    const offenders = files.flatMap((f) => code(f).split("\n").map((l, i) => (re.test(l) ? `${f}:${i + 1}` : "")).filter(Boolean));
    assert.deepEqual(offenders, []);
    assert.ok(!files.includes("normalize.ts") || !/clip\(/.test(code("normalize.ts")));
  });

  test("the SDK identifies itself as typescript 0.3.0", () => {
    const cfg = code("config.ts");
    assert.match(cfg, /SDK_LANGUAGE = "typescript"/);
    assert.match(cfg, /SDK_VERSION = "0\.3\.0"/);
  });
});

describe("the guard itself is not vacuous", () => {
  test("it flags quoted and dotted content fields in provider code", () => {
    assert.equal(scanProviderCode("wrap.ts", 'const m = getField(r, "messages");').length, 1);
    assert.equal(scanProviderCode("wrap.ts", "const t = response.text;").length, 1);
    assert.equal(scanProviderCode("wrap.ts", "const t = a.system;").length, 1);
    assert.equal(scanProviderCode("wrap.ts", 'const c = getField(r, "model");').length, 0);
  });

  test("comment stripping hides comments but not code, and survives // inside strings", () => {
    const stripped = stripComments('const u = "https://x.test/a"; // .message\n/* .stack */ const v = e.message;');
    assert.match(stripped, /https:\/\/x\.test\/a/);
    assert.ok(!stripped.includes("// .message") && !stripped.includes(".stack"));
    assert.match(stripped, /e\.message/);
  });
});
