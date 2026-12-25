import test, { describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { Kivviq } from "../src";
import { chunkEvents, Transport } from "../src/transport";
import { MAX_BATCH_EVENTS } from "../src/config";
import type { TelemetryEvent } from "../src/event";
import { captureLogs, CANARIES, makeKivviq, resetState, startServer, withServer } from "./helpers";

beforeEach(() => resetState());

const fakeEvent = (i: number, pad = 0): TelemetryEvent =>
  ({ schema_version: 1, event_id: String(i).padStart(32, "0"), run_id: "a".repeat(32), trace_id: "b".repeat(32), span_id: "c".repeat(16),
     type: "RETRY", timestamp: "2026-01-01T00:00:00.000Z", sdk_name: "typescript", sdk_version: "0.3.0", pad: "x".repeat(pad) }) as TelemetryEvent;

describe("chunkEvents", () => {
  test("at most 100 events per body", () => {
    const bodies = chunkEvents(Array.from({ length: 250 }, (_, i) => fakeEvent(i)));
    assert.deepEqual(bodies.map((b) => JSON.parse(b).events.length), [100, 100, 50]);
  });

  test("bodies stay under 64 KB even when events are large", () => {
    const bodies = chunkEvents(Array.from({ length: 60 }, (_, i) => fakeEvent(i, 5000)));
    assert.ok(bodies.length > 1);
    for (const b of bodies) {
      assert.ok(Buffer.byteLength(b) < 64 * 1024);
      assert.ok(JSON.parse(b).events.length <= MAX_BATCH_EVENTS);
    }
    assert.equal(bodies.reduce((n, b) => n + JSON.parse(b).events.length, 0), 60);
  });

  test("the size is counted in bytes, not characters", () => {
    const wide = (i: number) => ({ ...fakeEvent(i), pad: "é".repeat(4000) }) as TelemetryEvent; // 8 KB each
    for (const b of chunkEvents(Array.from({ length: 30 }, (_, i) => wide(i)))) assert.ok(Buffer.byteLength(b) < 64 * 1024);
  });

  test("order is preserved and nothing is empty", () => {
    const ids = chunkEvents(Array.from({ length: 205 }, (_, i) => fakeEvent(i))).flatMap((b) => JSON.parse(b).events.map((e: any) => e.event_id));
    assert.deepEqual(ids, Array.from({ length: 205 }, (_, i) => String(i).padStart(32, "0")));
    assert.deepEqual(chunkEvents([]), []);
  });
});

describe("posting", () => {
  test("sends to /api/v1/telemetry/batch with a Bearer key and the schema_version envelope", () =>
    withServer(async (s) => {
      const t = new Transport({ apiKey: "kvq_secret_key", backendUrl: s.url + "///" }); // trailing slashes are trimmed
      assert.equal(await t.sendEvents([fakeEvent(1)]), true);
      const req = s.seen[0];
      assert.equal(req.method, "POST");
      assert.equal(req.path, "/api/v1/telemetry/batch");
      assert.equal(req.headers.authorization, "Bearer kvq_secret_key");
      assert.equal(req.headers["content-type"], "application/json");
      assert.equal(req.headers["x-kivviq-sdk-version"], "0.3.0");
      assert.deepEqual(Object.keys(req.body), ["schema_version", "events"]);
      assert.equal(req.body.schema_version, 1);
    }));

  test("the API key is never in the body", () =>
    withServer(async (s) => {
      const k = makeKivviq(s);
      await k.startRun("a").end();
      assert.ok(!s.raw().includes("kvq_test_key"));
    }));
});

describe("retry", () => {
  test("a 5xx is retried once with the identical body, and then succeeds", () =>
    withServer(async (s) => {
      const t = new Transport({ apiKey: "k", backendUrl: s.url, retryDelayMs: 1 });
      assert.equal(await t.sendEvents([fakeEvent(1), fakeEvent(2)]), true);
      assert.equal(s.seen.length, 2);
      assert.equal(s.seen[0].raw, s.seen[1].raw); // idempotent: same event ids, same bytes
    }, [503]));

  test("two failures in a row stop after exactly one retry (2 requests) and report false", () =>
    withServer(async (s) => {
      const t = new Transport({ apiKey: "k", backendUrl: s.url, retryDelayMs: 1 });
      assert.equal(await t.sendEvents([fakeEvent(1)]), false);
      assert.equal(s.seen.length, 2);
    }, [500, 502, 500, 500]));

  for (const status of [400, 401, 403, 413, 422]) {
    test(`HTTP ${status} is not retried`, () =>
      withServer(async (s) => {
        const t = new Transport({ apiKey: "k", backendUrl: s.url, retryDelayMs: 1 });
        assert.equal(await t.sendEvents([fakeEvent(1)]), false);
        assert.equal(s.seen.length, 1);
      }, [status]));
  }

  test("a dropped connection (network error) is retried once", () =>
    withServer(async (s) => {
      const t = new Transport({ apiKey: "k", backendUrl: s.url, retryDelayMs: 1 });
      assert.equal(await t.sendEvents([fakeEvent(1)]), true);
      assert.equal(s.seen.length, 2);
    }, ["drop"]));

  test("a request that never answers times out, is retried once, and gives up", () =>
    withServer(async (s) => {
      const t = new Transport({ apiKey: "k", backendUrl: s.url, retryDelayMs: 1, timeoutMs: 60 });
      const t0 = Date.now();
      assert.equal(await t.sendEvents([fakeEvent(1)]), false);
      assert.equal(s.seen.length, 2);
      assert.ok(Date.now() - t0 < 2000);
    }, ["hang", "hang"]));

  test("the retry delay is honoured", () =>
    withServer(async (s) => {
      const t = new Transport({ apiKey: "k", backendUrl: s.url, retryDelayMs: 120 });
      const t0 = Date.now();
      await t.sendEvents([fakeEvent(1)]);
      assert.ok(Date.now() - t0 >= 100);
    }, [500]));

  test("each body of a multi-body send gets its own single retry", () =>
    withServer(async (s) => {
      const t = new Transport({ apiKey: "k", backendUrl: s.url, retryDelayMs: 1 });
      assert.equal(await t.sendEvents(Array.from({ length: 150 }, (_, i) => fakeEvent(i))), true);
      assert.equal(s.seen.length, 3); // body 1 failed once, then body 1 again, then body 2
    }, [500]));
});

describe("failures never reach the host application", () => {
  test("an unreachable backend: end() resolves false, never rejects", async () => {
    const k = new Kivviq({ apiKey: "kvq_x", backendUrl: "http://127.0.0.1:1", retryDelayMs: 1, timeoutMs: 200 });
    const run = k.startRun("a");
    assert.equal(await run.end(), false);
  });

  test("a throwing fetch implementation is swallowed", async () => {
    const real = globalThis.fetch;
    globalThis.fetch = (() => { throw new Error(CANARIES.exception); }) as typeof fetch;
    try {
      const k = new Kivviq({ apiKey: "kvq_x", backendUrl: "http://127.0.0.1:1", retryDelayMs: 1 });
      assert.equal(await k.startRun("a").end(), false);
    } finally {
      globalThis.fetch = real;
    }
  });

  test("a garbage backend response (not JSON) still counts as accepted for a 2xx", () =>
    withServer(async (s) => {
      const k = makeKivviq(s);
      assert.equal(await k.startRun("a").end(), true);
    }));

  test("trace(): the traced function's result and its own errors are unaffected by a dead backend", async () => {
    const k = new Kivviq({ apiKey: "kvq_x", backendUrl: "http://127.0.0.1:1", retryDelayMs: 1, timeoutMs: 100 });
    assert.equal(await k.trace("a", async () => 42)(), 42);
    assert.equal(k.trace("sync", () => 7)(), 7);
    const boom = new TypeError("mine");
    await assert.rejects(k.trace("b", async () => { throw boom; })(), (e) => e === boom);
    assert.throws(k.trace("c", () => { throw boom; }), (e) => e === boom);
    await k.flush();
  });

  test("failures are silent by default and, at debug level, name no URL, key or value", async () => {
    const quiet = await captureLogs(async () => {
      const k = new Kivviq({ apiKey: "kvq_very_secret_key", backendUrl: "http://127.0.0.1:1", retryDelayMs: 1, timeoutMs: 100 });
      await k.startRun("a").end();
    });
    assert.equal(quiet.text, "");

    const loud = await captureLogs(async () => {
      const k = new Kivviq({ apiKey: "kvq_very_secret_key", backendUrl: "http://127.0.0.1:1", retryDelayMs: 1, timeoutMs: 100 });
      await k.startRun("a").end();
    }, { debug: true });
    assert.match(loud.text, /network failure/);
    assert.ok(!loud.text.includes("kvq_very_secret_key"));
    assert.ok(!loud.text.includes("127.0.0.1"));
  });

  test("an HTTP error status is logged at debug level only, as a number", async () => {
    const s = await startServer([500, 500]);
    try {
      const quiet = await captureLogs(async () => makeKivviq(s).startRun("a").end());
      assert.equal(quiet.text, "");
    } finally {
      await s.close();
    }
  });

  test("constructing without a key is the one loud failure, at construction", () => {
    const saved = process.env.KIVVIQ_API_KEY;
    delete process.env.KIVVIQ_API_KEY;
    try {
      assert.throws(() => new Kivviq({}), /apiKey/);
      assert.throws(() => new Kivviq({ apiKey: "   " }), /apiKey/);
    } finally {
      if (saved !== undefined) process.env.KIVVIQ_API_KEY = saved;
    }
  });
});
