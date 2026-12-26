/**
 * Run: one execution of an agent.
 *
 * A Run collects typed, metadata-only events in memory and sends them to
 * Kivviq in batches. It records when things happened, how long they took,
 * which model and tool names were involved, token counts and error
 * categories. It never sees, and has no way to record, prompts, responses,
 * tool arguments or results.
 *
 * Telemetry must never break the developer's code: every method here swallows
 * its own failures.
 */

import { FLUSH_AT_EVENTS } from "./config";
import { currentFrame, frames } from "./context";
import {
  buildEvent,
  EventType,
  newId,
  newSpanId,
  TelemetryError,
  utcNowIso,
  type EventFields,
  type EventIds,
  type Operation,
  type RunStatus,
  type TelemetryEvent,
} from "./event";
import { debug, describeError, warn } from "./logger";
import * as sanitize from "./sanitize";
import type { ErrorInfo } from "./sanitize";
import type { Transport } from "./transport";

function isThenable(v: unknown): v is PromiseLike<unknown> {
  return (
    v !== null &&
    (typeof v === "object" || typeof v === "function") &&
    typeof (v as { then?: unknown }).then === "function"
  );
}

/** A thrown AbortError means the work was cancelled, not that it failed. */
export function isAbort(err: unknown): boolean {
  try {
    if (err === null || typeof err !== "object") return false;
    return (err as { name?: unknown }).name === "AbortError";
  } catch {
    return false;
  }
}

export interface LlmCallInfo {
  /** Provider name; anything outside the known list is recorded as "other". */
  provider: string;
  /** Model name; must be a plain label or it is recorded as "unknown". */
  model: unknown;
  /** Epoch milliseconds when the call started (Date.now()). */
  startedAt: number;
  /** performance.now() when the call started. Gives a monotonic duration when present. */
  startedPerf?: number;
  /** The thrown value if the call failed. Only its category and class name are used. */
  error?: unknown;
  /** True when the call failed but there is no thrown value to describe. Rarely needed. */
  failed?: boolean;
  operation?: Operation;
  toolsAvailableCount?: number;
  tokensIn?: unknown;
  tokensOut?: unknown;
  stopReason?: unknown;
  toolCallsRequestedCount?: number;
}

export class Run {
  readonly runId = newId();
  readonly traceId = newId();
  readonly rootSpanId = newSpanId();

  private ended = false;
  private closing = false;
  private buffer: TelemetryEvent[] = [];
  private readonly startedPerf = performance.now();
  private firstErrorCategory: string | undefined;
  private readonly background = new Set<Promise<void>>();
  private lostBackground = false;

  /** @internal Use Kivviq.startRun(). Never touches the network. */
  constructor(
    private readonly transport: Transport,
    agentName: unknown = "unknown",
    environment?: unknown,
  ) {
    this.emit(EventType.AGENT_START, this.rootSpanId, undefined, undefined, {
      agent_name: sanitize.cleanLabel(agentName, "agent name"),
      environment: sanitize.cleanEnvironment(environment),
    });
  }

  // ── Public API ──────────────────────────────────────

  /**
   * Record a tool call. Only the tool's name, how long it took and whether it
   * failed are recorded. What went in and what came out is never seen.
   *
   *     const hits = await run.withTool("search", () => search(query));
   *
   * Works for sync and async functions. Model calls made inside become
   * children of the tool's span. The function's own exception is re-thrown.
   */
  withTool<T>(name: string, fn: () => T): T {
    const startedAt = Date.now();
    const startedPerf = performance.now();
    const parent = this.currentSpan();
    const span = newSpanId();
    const settle = (failed: boolean, error?: unknown) =>
      this.recordTool(span, parent, name, startedAt, startedPerf, failed, error);

    let result: T;
    try {
      result = frames.run({ run: this, spanId: span }, fn);
    } catch (err) {
      settle(true, err);
      throw err;
    }
    if (isThenable(result)) {
      return result.then(
        (value) => {
          settle(false);
          return value;
        },
        (err: unknown) => {
          settle(true, err);
          throw err;
        },
      ) as T;
    }
    settle(false);
    return result;
  }

  /** Record that an operation is being tried again. */
  retry(attempt: number, error?: unknown, delayMs?: number): boolean {
    let category = "unknown";
    if (error !== undefined && error !== null) category = sanitize.categorizeException(error).category;
    return this.emit(EventType.RETRY, this.currentSpan(), undefined, undefined, {
      attempt,
      reason_category: category as ErrorInfo["category"],
      delay_ms: delayMs,
    });
  }

  /**
   * End the run and send whatever is still buffered.
   *
   * `status` is "success", "error" or "cancelled". Pass the thrown value as
   * `error` and Kivviq records its category and class name. Its message is
   * never read. Resolves to true if Kivviq accepted every batch of this run.
   * Never rejects.
   */
  async end(status: RunStatus = "success", error?: unknown): Promise<boolean> {
    if (this.ended) {
      warn(`run ${this.runId} has already been ended.`);
      return false;
    }
    this.ended = true;
    this.closing = true;
    try {
      if (status !== "success" && status !== "error" && status !== "cancelled") status = "error";

      let category: string | undefined;
      if (error !== undefined && error !== null && status !== "success") {
        const info = sanitize.categorizeException(error);
        category = info.category;
        this.emit(EventType.ERROR, this.rootSpanId, undefined, undefined, info);
      } else if (status === "error") {
        category = this.firstErrorCategory ?? "unknown";
      }

      this.emit(EventType.AGENT_END, this.rootSpanId, undefined, undefined, {
        status,
        duration_ms: Math.max(0, Math.floor(performance.now() - this.startedPerf)),
        error_category: category as ErrorInfo["category"] | undefined,
      });
    } catch (err) {
      debug(`could not end run: ${describeError(err)}`);
    }
    this.closing = false;
    await Promise.all([...this.background]);
    const sent = await this.flush();
    return sent && !this.lostBackground;
  }

  /** Send buffered events now. Resolves to true if nothing was lost. Never rejects. */
  async flush(): Promise<boolean> {
    const pending = this.buffer;
    this.buffer = [];
    if (pending.length === 0) return true;
    try {
      return await this.transport.sendEvents(pending);
    } catch (err) {
      debug(`could not send events: ${describeError(err)}`);
      return false;
    }
  }

  // ── Used by the provider wrappers ───────────────────

  /** Record one model call as an LLM_REQUEST / LLM_RESPONSE pair. Never throws. */
  recordLlmCall(info: LlmCallInfo): void {
    try {
      const span = newSpanId();
      const parent = this.currentSpan();
      const elapsed =
        typeof info.startedPerf === "number" ? performance.now() - info.startedPerf : Date.now() - info.startedAt;
      const durationMs = Math.max(0, Math.floor(elapsed));
      const tIn = sanitize.safeInt(info.tokensIn, 1e9);
      const tOut = sanitize.safeInt(info.tokensOut, 1e9);
      const tTotal = tIn !== undefined || tOut !== undefined ? (tIn ?? 0) + (tOut ?? 0) : undefined;
      const timestamp = utcNowIso(info.startedAt);

      this.emit(EventType.LLM_REQUEST, span, parent, timestamp, {
        provider: sanitize.cleanProvider(info.provider),
        model: sanitize.cleanLabel(info.model, "model name"),
        operation: info.operation ?? "chat",
        tools_available_count: info.toolsAvailableCount,
      });

      const hasFailure = info.failed === true || (info.error !== undefined && info.error !== null);
      const failure = hasFailure ? sanitize.categorizeException(info.error, "llm") : undefined;
      this.emit(EventType.LLM_RESPONSE, span, parent, undefined, {
        status: failure ? "error" : "success",
        duration_ms: durationMs,
        tokens_in: tIn,
        tokens_out: tOut,
        tokens_total: tTotal,
        stop_reason: sanitize.normalizeStopReason(info.stopReason),
        tool_calls_requested_count: info.toolCallsRequestedCount,
        error_category: failure?.category,
        error_code: failure?.code,
      });
      if (failure) {
        this.noteError(failure.category);
        this.emit(EventType.ERROR, span, parent, undefined, failure);
      }
    } catch (err) {
      debug(`could not record an LLM call: ${describeError(err)}`);
    }
  }

  // ── Internals ───────────────────────────────────────

  /** The span new calls hang under: the active tool of THIS run, else the root. */
  private currentSpan(): string {
    const frame = currentFrame();
    return frame && frame.run === this ? frame.spanId : this.rootSpanId;
  }

  private recordTool(
    span: string,
    parent: string,
    name: unknown,
    startedAt: number,
    startedPerf: number,
    failed: boolean,
    error?: unknown,
  ): void {
    try {
      const clean = sanitize.cleanLabel(name, "tool name");
      this.emit(EventType.TOOL_START, span, parent, utcNowIso(startedAt), { tool_name: clean });
      const failure = failed ? sanitize.categorizeException(error, "tool") : undefined;
      this.emit(EventType.TOOL_END, span, parent, undefined, {
        tool_name: clean,
        status: failure ? "error" : "success",
        duration_ms: Math.max(0, Math.floor(performance.now() - startedPerf)),
        error_category: failure?.category,
        error_code: failure?.code,
      });
      if (failure) {
        this.noteError(failure.category);
        this.emit(EventType.ERROR, span, parent, undefined, failure);
      }
    } catch (err) {
      debug(`could not record a tool call: ${describeError(err)}`);
    }
  }

  private noteError(category: string): void {
    if (this.firstErrorCategory === undefined) this.firstErrorCategory = category;
  }

  /** Build, validate and buffer one event. Never throws. */
  private emit<T extends EventType>(
    type: T,
    spanId: string,
    parentSpanId: string | undefined,
    timestamp: string | undefined,
    fields: object,
  ): boolean {
    if (this.ended && !this.closing) return false;
    let event: TelemetryEvent;
    try {
      const ids: EventIds = { runId: this.runId, traceId: this.traceId, spanId, parentSpanId, timestamp };
      event = buildEvent(type, ids, fields as EventFields[T]);
    } catch (err) {
      if (err instanceof TelemetryError) debug(`dropped a ${type} event: ${err.reason}`);
      else debug(`dropped a ${type} event: ${describeError(err)}`);
      return false;
    }
    this.buffer.push(event);
    if (this.buffer.length >= FLUSH_AT_EVENTS && !this.closing && !this.ended) this.flushInBackground();
    return true;
  }

  private flushInBackground(): void {
    const p: Promise<void> = this.flush().then((ok) => {
      if (!ok) this.lostBackground = true;
    });
    this.background.add(p);
    void p.finally(() => this.background.delete(p));
  }

  toString(): string {
    return `<Run id=${this.runId} ended=${this.ended}>`;
  }
}
