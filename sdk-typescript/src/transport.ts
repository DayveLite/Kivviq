/**
 * Sends telemetry batches to the Kivviq backend.
 *
 * Rules:
 *  1. Never throw into the host application. Every failure is swallowed and
 *     reported as `false`.
 *  2. Retry once, and only on a network error, a timeout, 429 or 5xx. A batch
 *     carries event ids, so the backend ignores a repeat.
 *  3. Log failures at debug level, naming the kind of failure and never a
 *     value.
 */

import {
  MAX_BATCH_EVENTS,
  MAX_BODY_BYTES,
  REQUEST_TIMEOUT_MS,
  RETRY_DELAY_MS,
  SCHEMA_VERSION,
  SDK_VERSION,
  TELEMETRY_PATH,
} from "./config";
import { debug, describeError } from "./logger";
import type { TelemetryEvent } from "./event";

export interface TransportOptions {
  apiKey: string;
  backendUrl: string;
  timeoutMs?: number;
  retryDelayMs?: number;
}

/**
 * Split events into request bodies: at most MAX_BATCH_EVENTS events each and
 * under MAX_BODY_BYTES bytes of JSON. Returns the serialised bodies.
 */
export function chunkEvents(events: readonly TelemetryEvent[]): string[] {
  const head = `{"schema_version":${SCHEMA_VERSION},"events":[`;
  const tail = "]}";
  const overhead = Buffer.byteLength(head) + Buffer.byteLength(tail);
  const bodies: string[] = [];
  let parts: string[] = [];
  let size = overhead;
  const close = () => {
    if (parts.length) bodies.push(head + parts.join(",") + tail);
    parts = [];
    size = overhead;
  };
  for (const event of events) {
    const text = JSON.stringify(event);
    const bytes = Buffer.byteLength(text) + 1; // plus the comma
    if (parts.length > 0 && (parts.length >= MAX_BATCH_EVENTS || size + bytes > MAX_BODY_BYTES)) close();
    parts.push(text);
    size += bytes;
  }
  close();
  return bodies;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class Transport {
  private readonly url: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly retryDelayMs: number;

  constructor(opts: TransportOptions) {
    this.url = opts.backendUrl.replace(/\/+$/, "") + TELEMETRY_PATH;
    this.apiKey = opts.apiKey;
    this.timeoutMs = opts.timeoutMs ?? REQUEST_TIMEOUT_MS;
    this.retryDelayMs = opts.retryDelayMs ?? RETRY_DELAY_MS;
  }

  /** Send events in as many bodies as needed. True only if every body was accepted. Never throws. */
  async sendEvents(events: readonly TelemetryEvent[]): Promise<boolean> {
    let ok = true;
    try {
      for (const body of chunkEvents(events)) {
        if (!(await this.post(body))) ok = false;
      }
    } catch (err) {
      debug(`could not send events: ${describeError(err)}`);
      ok = false;
    }
    return ok;
  }

  /** One POST, retried once when a repeat is safe. Never throws. */
  async post(body: string): Promise<boolean> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const { ok, retryable } = await this.once(body);
      if (ok) return true;
      if (!retryable || attempt === 1) return false;
      await sleep(this.retryDelayMs);
    }
    return false;
  }

  private async once(body: string): Promise<{ ok: boolean; retryable: boolean }> {
    try {
      const res = await fetch(this.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
          "X-Kivviq-SDK-Version": SDK_VERSION,
        },
        body,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      try {
        await res.arrayBuffer(); // free the connection
      } catch {
        /* ignore */
      }
      if (res.ok) return { ok: true, retryable: false };
      const retryable = res.status === 429 || (res.status >= 500 && res.status <= 599);
      debug(`POST failed with HTTP status ${res.status}.`);
      return { ok: false, retryable };
    } catch (err) {
      // A timeout, a refused connection or a reset. Safe to repeat.
      debug(`network failure: ${describeError(err)}`);
      return { ok: false, retryable: true };
    }
  }
}
