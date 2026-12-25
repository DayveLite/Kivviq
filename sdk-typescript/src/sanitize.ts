/**
 * The privacy gate.
 *
 * Kivviq records operational metadata only. Nothing a customer's end user
 * typed, nothing a model said and nothing a tool received or returned may
 * leave the application. This module holds the rules that make that true:
 *
 *  - labels (agent, tool and model names) must look like plain identifiers and
 *    must not look like private data;
 *  - exceptions are reduced to a category, a class name and a safe code. The
 *    exception's message, arguments, cause and stack are never read;
 *  - numbers are accepted only as bounded integers.
 *
 * The same rules are written in schemas/telemetry-v1.schema.json and the
 * backend enforces them again. This file is the SDK's copy.
 *
 * Nothing here puts a rejected value into a log line.
 */

import { warnOnce } from "./logger";

export const LABEL_RE = /^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,63}$/;
export const ENV_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,31}$/;
export const CODE_RE = /^[A-Za-z0-9_.-]{1,64}$/;
export const CLASS_RE = /^[A-Za-z_][A-Za-z0-9_]{0,79}$/;

/** Things that look like private data. A label or code matching any of these is rejected. */
export const PRIVATE_PATTERNS: readonly RegExp[] = [
  /[0-9]{10,}/, // phone, card or account numbers
  /eyJ[A-Za-z0-9_-]{10,}/, // JWTs
  /(sk|pk|rk|kvq|ghp|gho|xox[abp])[_-][A-Za-z0-9_-]{12,}/, // API keys
  /[A-Za-z0-9]{32,}/, // long opaque tokens
  /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/, // UUIDs
];

export const PROVIDERS: ReadonlySet<string> = new Set([
  "openai", "anthropic", "gemini", "mistral", "ollama", "bedrock",
  "azure_openai", "deepseek", "groq", "together", "fireworks",
  "openrouter", "xai", "perplexity", "other",
]);

export const CATEGORIES: ReadonlySet<string> = new Set([
  "timeout", "rate_limit", "auth", "network", "provider_error",
  "validation", "tool_error", "internal", "unknown",
]);

export const STOP_REASONS: ReadonlySet<string> = new Set([
  "stop", "length", "tool_use", "content_filter", "error", "other",
]);

export type ErrorCategory =
  | "timeout" | "rate_limit" | "auth" | "network" | "provider_error"
  | "validation" | "tool_error" | "internal" | "unknown";
export type StopReason = "stop" | "length" | "tool_use" | "content_filter" | "error" | "other";

/** Provider error codes that are fixed vocabulary, never free text. */
const SAFE_ERROR_CODES: ReadonlySet<string> = new Set([
  "rate_limit_exceeded", "insufficient_quota", "context_length_exceeded",
  "invalid_api_key", "invalid_request_error", "model_not_found",
  "server_error", "overloaded_error", "authentication_error",
  "permission_error", "not_found_error", "rate_limit_error", "api_error",
  "timeout", "ThrottlingException", "ValidationException",
  "AccessDeniedException", "ModelTimeoutException",
  "ServiceUnavailableException", "ModelNotReadyException",
  "InternalServerException", "ResourceNotFoundException",
]);

export function looksPrivate(text: string): boolean {
  return PRIVATE_PATTERNS.some((p) => p.test(text));
}

export function isSafeLabel(value: unknown, pattern: RegExp = LABEL_RE): value is string {
  return typeof value === "string" && pattern.test(value) && !looksPrivate(value);
}

export function isSafeCode(value: unknown): value is string {
  return typeof value === "string" && CODE_RE.test(value) && !looksPrivate(value);
}

export function isSafeClassName(value: unknown): value is string {
  return typeof value === "string" && CLASS_RE.test(value) && !looksPrivate(value);
}

/**
 * Return value if it is a legal label, otherwise the fallback.
 * The warning names what was rejected ("tool name") but never shows it.
 */
export function cleanLabel(value: unknown, what: string, fallback = "unknown"): string {
  if (isSafeLabel(value)) return value;
  warnOnce(
    "label:" + what,
    `a ${what} was replaced with '${fallback}' because it is not a plain label ` +
      "(letters, digits, _ . : / -, up to 64 characters) or it looks like private data. " +
      "Kivviq never records free text.",
  );
  return fallback;
}

export function cleanEnvironment(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (isSafeLabel(value, ENV_RE)) return value;
  warnOnce("environment", "the environment name was ignored because it is not a plain label.");
  return undefined;
}

export function cleanProvider(value: unknown): string {
  const text = (typeof value === "string" ? value : "").toLowerCase().replace(/-/g, "_");
  return PROVIDERS.has(text) ? text : "other";
}

/** A bounded integer, or undefined. Booleans, strings, NaN, Infinity and fractions are refused. */
export function safeInt(value: unknown, hi: number, lo = 0): number | undefined {
  if (typeof value !== "number" || !Number.isInteger(value)) return undefined;
  return value >= lo && value <= hi ? value : undefined;
}

const STOP_MAP: ReadonlyMap<string, StopReason> = new Map<string, StopReason>([
  ["stop", "stop"], ["end_turn", "stop"], ["stop_sequence", "stop"], ["eos", "stop"],
  ["length", "length"], ["max_tokens", "length"], ["model_length", "length"],
  ["tool_calls", "tool_use"], ["tool_use", "tool_use"], ["function_call", "tool_use"],
  ["content_filter", "content_filter"], ["safety", "content_filter"],
  ["guardrail_intervened", "content_filter"], ["content_filtered", "content_filter"],
  ["recitation", "content_filter"], ["blocklist", "content_filter"],
  ["error", "error"],
]);

export function normalizeStopReason(value: unknown): StopReason | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  // Strings, and enum-like objects that carry a `name` ("FinishReason.STOP").
  let text: unknown = value;
  if (typeof value === "object") {
    try {
      text = (value as { name?: unknown }).name;
    } catch {
      text = undefined;
    }
  }
  if (typeof text !== "string") return "other";
  const last = text.slice(text.lastIndexOf(".") + 1).trim().toLowerCase();
  if (last === "") return undefined;
  return STOP_MAP.get(last) ?? "other";
}

// ── Exceptions → category, class name, code ─────────────────────────────

export interface ErrorInfo {
  category: ErrorCategory;
  /** Absent when the thrown value was not an object with a plain class name. */
  exception_class?: string;
  code?: string;
  retryable: boolean;
}

export type ErrorContext = "llm" | "tool" | "internal";

/** Read a property without ever letting a throwing getter escape. */
function peek(obj: unknown, key: string): unknown {
  try {
    if (obj === null || obj === undefined) return undefined;
    if (typeof obj !== "object" && typeof obj !== "function") return undefined;
    return (obj as Record<string, unknown>)[key];
  } catch {
    return undefined;
  }
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function httpStatus(err: unknown): number | undefined {
  const candidates: unknown[] = [
    peek(err, "status"), peek(err, "statusCode"), peek(err, "status_code"),
    peek(err, "httpStatus"), peek(err, "http_status"),
  ];
  const response = peek(err, "response");
  candidates.push(peek(response, "status"), peek(response, "statusCode"), peek(response, "status_code"));
  candidates.push(peek(peek(err, "$metadata"), "httpStatusCode")); // AWS SDK v3
  for (const c of candidates) {
    const n = safeInt(c, 599, 100);
    if (n !== undefined) return n;
  }
  return undefined;
}

/** A provider's own error code, but only if it is in the fixed vocabulary. */
function providerCode(err: unknown): string | undefined {
  const found: unknown[] = [peek(err, "code"), peek(err, "type"), peek(err, "name")];
  for (const key of ["body", "error"]) {
    const body = peek(err, key);
    if (isPlainRecord(body)) {
      const inner = isPlainRecord(peek(body, "error")) ? peek(body, "error") : body;
      found.push(peek(inner, "code"), peek(inner, "type"));
    }
  }
  const response = peek(err, "response");
  const awsError = peek(response, "Error");
  if (isPlainRecord(awsError)) found.push(peek(awsError, "Code"));
  for (const c of found) {
    if (typeof c === "string" && SAFE_ERROR_CODES.has(c)) return c;
  }
  return undefined;
}

function categoryFromStatus(status: number): ErrorCategory | undefined {
  if (status === 401 || status === 403) return "auth";
  if (status === 408 || status === 504) return "timeout";
  if (status === 429) return "rate_limit";
  if ([400, 404, 409, 413, 422].includes(status)) return "validation";
  if (status >= 500 && status <= 599) return "provider_error";
  return undefined;
}

/** Class names up the prototype chain, plus the `name` and Node `code` labels. Never the message. */
function classNames(err: unknown): string[] {
  const names: string[] = [];
  try {
    let proto: unknown = isPlainRecord(err) ? Object.getPrototypeOf(err) : undefined;
    for (let depth = 0; proto && depth < 20; depth++) {
      const n = peek(peek(proto, "constructor"), "name");
      if (typeof n === "string") names.push(n);
      proto = Object.getPrototypeOf(proto);
    }
  } catch {
    /* ignore */
  }
  // DOMException("...", "TimeoutError") and Node errors carry the kind in `name` / `code`.
  for (const key of ["name", "code"]) {
    const n = peek(err, key);
    if (typeof n === "string" && n.length <= 80) names.push(n);
  }
  return names;
}

const VALIDATION_CLASSES = new Set(["TypeError", "RangeError", "SyntaxError", "URIError"]);

function categoryFromName(err: unknown): ErrorCategory | undefined {
  const names = classNames(err);
  const joined = names.join(" ").toLowerCase();
  if (/timeout|timedout|etimedout|esockettimedout/.test(joined)) return "timeout";
  if (/ratelimit|throttl|toomanyrequests/.test(joined)) return "rate_limit";
  if (/authentication|unauthorized|forbidden|permissiondenied|accessdenied/.test(joined)) return "auth";
  if (/connectionerror|connecterror|networkerror|dnserror|sslerror|socketerror|brokenpipe|connectionreset|econnreset|econnrefused|enotfound|eai_again|epipe|econnaborted/.test(joined)) return "network";
  if (joined.includes("validation") || names.some((n) => VALIDATION_CLASSES.has(n))) return "validation";
  return undefined;
}

/**
 * Reduce a thrown value to what Kivviq may record.
 *
 * `context` only decides the generic bucket used when nothing more specific
 * is known. The value's message, args, cause and stack are never read.
 */
export function categorizeException(err: unknown, context: ErrorContext = "internal"): ErrorInfo {
  const status = httpStatus(err);
  let category: ErrorCategory | undefined =
    (status ? categoryFromStatus(status) : undefined) ?? categoryFromName(err);
  if (category === undefined) {
    category = context === "llm" ? "provider_error" : context === "tool" ? "tool_error" : "unknown";
  } else if (category === "validation" && context === "tool" && status === undefined) {
    category = "tool_error";
  }

  let cls: string | undefined;
  if (isPlainRecord(err)) {
    try {
      const n = peek(peek(Object.getPrototypeOf(err), "constructor"), "name");
      cls = isSafeClassName(n) ? n : "Exception";
    } catch {
      cls = "Exception";
    }
  }

  const code = status ? String(status) : providerCode(err);

  const out: ErrorInfo = {
    category,
    retryable:
      category === "timeout" || category === "rate_limit" || category === "network" ||
      (status !== undefined && (status === 429 || (status >= 500 && status <= 599))),
  };
  if (cls) out.exception_class = cls;
  if (code) out.code = code;
  return out;
}
