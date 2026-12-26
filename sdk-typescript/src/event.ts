/**
 * Typed telemetry events.
 *
 * This is the only way an event is built. Each event type has a fixed list of
 * fields; any other field is refused. There is no field that can carry a
 * prompt, a response, a tool argument or a tool result, and no function here
 * takes a free-form object.
 *
 * The rules mirror schemas/telemetry-v1.schema.json.
 */

import { randomBytes, randomUUID } from "node:crypto";
import { SCHEMA_VERSION, SDK_LANGUAGE, SDK_VERSION } from "./config";
import * as sanitize from "./sanitize";
import type { ErrorCategory, StopReason } from "./sanitize";

/** An event could not be built. The event is dropped; developer code is never affected. */
export class TelemetryError extends Error {
  /** A fixed explanation. Safe to log: it never contains a caller's value. */
  readonly reason: string;
  constructor(reason: string) {
    super(reason);
    this.name = "TelemetryError";
    this.reason = reason;
  }
}

export const EventType = {
  AGENT_START: "AGENT_START",
  AGENT_END: "AGENT_END",
  LLM_REQUEST: "LLM_REQUEST",
  LLM_RESPONSE: "LLM_RESPONSE",
  TOOL_START: "TOOL_START",
  TOOL_END: "TOOL_END",
  ERROR: "ERROR",
  RETRY: "RETRY",
} as const;
export type EventType = (typeof EventType)[keyof typeof EventType];

export const ALL_EVENT_TYPES: ReadonlySet<string> = new Set(Object.values(EventType));

export type RunStatus = "success" | "error" | "cancelled";
export type CallStatus = "success" | "error";
export type Operation = "chat" | "completion" | "embedding";

/** The fields each event type accepts (besides the common ones). `?` marks optional fields. */
export interface EventFields {
  AGENT_START: { agent_name: string; environment?: string };
  AGENT_END: { status: RunStatus; duration_ms: number; error_category?: ErrorCategory };
  LLM_REQUEST: { provider: string; model: string; operation: Operation; tools_available_count?: number };
  LLM_RESPONSE: {
    status: CallStatus;
    duration_ms: number;
    tokens_in?: number;
    tokens_out?: number;
    tokens_total?: number;
    stop_reason?: StopReason;
    tool_calls_requested_count?: number;
    error_category?: ErrorCategory;
    error_code?: string;
  };
  TOOL_START: { tool_name: string };
  TOOL_END: {
    tool_name: string;
    status: CallStatus;
    duration_ms: number;
    error_category?: ErrorCategory;
    error_code?: string;
  };
  ERROR: { category: ErrorCategory; code?: string; exception_class?: string; retryable?: boolean };
  RETRY: { attempt: number; reason_category: ErrorCategory; delay_ms?: number };
}

export interface TelemetryEvent {
  schema_version: 1;
  event_id: string;
  run_id: string;
  trace_id: string;
  span_id: string;
  parent_span_id?: string;
  type: EventType;
  timestamp: string;
  sdk_name: string;
  sdk_version: string;
  [field: string]: unknown;
}

type Check = (value: unknown) => unknown;

const label: Check = (v) => {
  if (!sanitize.isSafeLabel(v)) throw new TelemetryError("not a plain label");
  return v;
};
const env: Check = (v) => {
  if (!sanitize.isSafeLabel(v, sanitize.ENV_RE)) throw new TelemetryError("not a plain environment label");
  return v;
};
const code: Check = (v) => {
  if (!sanitize.isSafeCode(v)) throw new TelemetryError("not a safe code");
  return v;
};
const className: Check = (v) => {
  if (!sanitize.isSafeClassName(v)) throw new TelemetryError("not a class name");
  return v;
};
const oneOf = (allowed: ReadonlySet<string>): Check => (v) => {
  if (typeof v !== "string" || !allowed.has(v)) throw new TelemetryError("value not in the allowed list");
  return v;
};
const int = (lo: number, hi: number): Check => (v) => {
  const n = sanitize.safeInt(v, hi, lo);
  if (n === undefined) throw new TelemetryError("not an integer in range");
  return n;
};
const bool: Check = (v) => {
  if (typeof v !== "boolean") throw new TelemetryError("not a boolean");
  return v;
};

const STATUS = oneOf(new Set(["success", "error"]));
const AGENT_STATUS = oneOf(new Set(["success", "error", "cancelled"]));
const CATEGORY = oneOf(sanitize.CATEGORIES);
const PROVIDER = oneOf(sanitize.PROVIDERS);
const STOP = oneOf(sanitize.STOP_REASONS);
const OPERATION = oneOf(new Set(["chat", "completion", "embedding"]));
const DURATION = int(0, 86_400_000);

type Spec = { required: ReadonlyMap<string, Check>; optional: ReadonlyMap<string, Check> };
const spec = (required: Record<string, Check>, optional: Record<string, Check> = {}): Spec => ({
  required: new Map(Object.entries(required)),
  optional: new Map(Object.entries(optional)),
});

const SPECS: ReadonlyMap<string, Spec> = new Map<string, Spec>([
  [EventType.AGENT_START, spec({ agent_name: label }, { environment: env })],
  [EventType.AGENT_END, spec({ status: AGENT_STATUS, duration_ms: DURATION }, { error_category: CATEGORY })],
  [
    EventType.LLM_REQUEST,
    spec({ provider: PROVIDER, model: label, operation: OPERATION }, { tools_available_count: int(0, 10_000) }),
  ],
  [
    EventType.LLM_RESPONSE,
    spec(
      { status: STATUS, duration_ms: DURATION },
      {
        tokens_in: int(0, 1e9),
        tokens_out: int(0, 1e9),
        tokens_total: int(0, 2e9),
        stop_reason: STOP,
        tool_calls_requested_count: int(0, 10_000),
        error_category: CATEGORY,
        error_code: code,
      },
    ),
  ],
  [EventType.TOOL_START, spec({ tool_name: label })],
  [
    EventType.TOOL_END,
    spec({ tool_name: label, status: STATUS, duration_ms: DURATION }, { error_category: CATEGORY, error_code: code }),
  ],
  [EventType.ERROR, spec({ category: CATEGORY }, { code, exception_class: className, retryable: bool })],
  [
    EventType.RETRY,
    spec({ attempt: int(1, 1000), reason_category: CATEGORY }, { delay_ms: int(0, 3_600_000) }),
  ],
]);

/** 32 hex characters. */
export function newId(): string {
  return randomUUID().replace(/-/g, "");
}

/** 16 hex characters. */
export function newSpanId(): string {
  return randomBytes(8).toString("hex");
}

/** UTC, millisecond precision, ending in Z. A bad or missing time becomes "now". */
export function utcNowIso(epochMs?: number): string {
  const ms = typeof epochMs === "number" && Number.isFinite(epochMs) ? epochMs : Date.now();
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

const ID32 = /^[0-9a-f]{32}$/;
const ID16 = /^[0-9a-f]{16}$/;

export interface EventIds {
  runId: string;
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  /** ISO timestamp; defaults to now. */
  timestamp?: string;
}

/**
 * Build one event, or throw TelemetryError.
 *
 * Unknown fields and invalid required fields throw. An invalid optional field
 * is dropped, so one odd value does not cost the whole event.
 */
export function buildEvent<T extends EventType>(type: T, ids: EventIds, fields: EventFields[T]): TelemetryEvent {
  const s = SPECS.get(type as string);
  if (!s) throw new TelemetryError("unknown event type");

  for (const [name, value, pattern] of [
    ["run_id", ids.runId, ID32],
    ["trace_id", ids.traceId, ID32],
    ["span_id", ids.spanId, ID16],
  ] as const) {
    if (!(typeof value === "string" && pattern.test(value))) throw new TelemetryError("bad identifier: " + name);
  }
  if (ids.parentSpanId !== undefined && !(typeof ids.parentSpanId === "string" && ID16.test(ids.parentSpanId))) {
    throw new TelemetryError("bad identifier: parent_span_id");
  }

  const event: TelemetryEvent = {
    schema_version: SCHEMA_VERSION,
    event_id: newId(),
    run_id: ids.runId,
    trace_id: ids.traceId,
    span_id: ids.spanId,
    type,
    timestamp: ids.timestamp ?? utcNowIso(),
    sdk_name: SDK_LANGUAGE,
    sdk_version: SDK_VERSION,
  };
  if (ids.parentSpanId) event.parent_span_id = ids.parentSpanId;

  const given = fields as unknown as Record<string, unknown>;
  const extra = Object.keys(given).filter((k) => !s.required.has(k) && !s.optional.has(k));
  if (extra.length) {
    // Field names are code, not data, so naming them is safe.
    throw new TelemetryError(`field not allowed for ${type}: ${extra.sort().join(", ")}`);
  }

  for (const [name, check] of s.required) {
    const value = Object.prototype.hasOwnProperty.call(given, name) ? given[name] : undefined;
    if (value === undefined || value === null) throw new TelemetryError("missing required field: " + name);
    event[name] = check(value);
  }
  for (const [name, check] of s.optional) {
    const value = Object.prototype.hasOwnProperty.call(given, name) ? given[name] : undefined;
    if (value === undefined || value === null) continue;
    try {
      event[name] = check(value);
    } catch {
      /* drop the odd optional value */
    }
  }
  return event;
}

/** The fields an event type accepts. For tests and tooling. */
export function allowedFields(type: EventType): { required: string[]; optional: string[] } {
  const s = SPECS.get(type);
  if (!s) throw new TelemetryError("unknown event type");
  return { required: [...s.required.keys()], optional: [...s.optional.keys()] };
}
