
/**
 * The privacy gate.
 *
 * Kivviq records operational metadata only. Nothing a customer's end user
 * typed, nothing a model said and nothing a tool received or returned may
 * leave the application.
 *
 * Exceptions are reduced to a category, a class name and a safe code.
 * Exception messages, arguments, causes and stacks are never read.
 *
 * Property inspection uses descriptors and never invokes ordinary getters.
 * Note: JavaScript Proxy traps can execute during reflection.
 *
 * Nothing here puts a rejected value into a log line.
 */

import { warnOnce } from "./logger";

export const LABEL_RE = /^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,63}$/;
export const ENV_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,31}$/;
export const CODE_RE = /^[A-Za-z0-9_.-]{1,64}$/;
export const CLASS_RE = /^[A-Za-z_][A-Za-z0-9_]{0,79}$/;

export const PRIVATE_PATTERNS: readonly RegExp[] = [
  /[0-9]{10,}/,
  /eyJ[A-Za-z0-9_-]{10,}/,
  /(sk|pk|rk|kvq|ghp|gho|xox[abp])[_-][A-Za-z0-9_-]{12,}/,
  /[A-Za-z0-9]{32,}/,
  /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/,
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

export type StopReason =
  | "stop" | "length" | "tool_use" | "content_filter" | "error" | "other";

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
  return PRIVATE_PATTERNS.some((pattern) => pattern.test(text));
}

export function isSafeLabel(
  value: unknown,
  pattern: RegExp = LABEL_RE,
): value is string {
  return typeof value === "string" &&
    pattern.test(value) &&
    !looksPrivate(value);
}

export function isSafeCode(value: unknown): value is string {
  return typeof value === "string" &&
    CODE_RE.test(value) &&
    !looksPrivate(value);
}

export function isSafeClassName(value: unknown): value is string {
  return typeof value === "string" &&
    CLASS_RE.test(value) &&
    !looksPrivate(value);
}

export function cleanLabel(
  value: unknown,
  what: string,
  fallback = "unknown",
): string {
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
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (isSafeLabel(value, ENV_RE)) return value;

  warnOnce(
    "environment",
    "the environment name was ignored because it is not a plain label.",
  );

  return undefined;
}

export function cleanProvider(value: unknown): string {
  const text = (
    typeof value === "string" ? value : ""
  ).toLowerCase().replace(/-/g, "_");

  return PROVIDERS.has(text) ? text : "other";
}

export function safeInt(
  value: unknown,
  hi: number,
  lo = 0,
): number | undefined {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return undefined;
  }

  return value >= lo && value <= hi ? value : undefined;
}

const STOP_MAP: ReadonlyMap<string, StopReason> =
  new Map<string, StopReason>([
    ["stop", "stop"],
    ["end_turn", "stop"],
    ["stop_sequence", "stop"],
    ["eos", "stop"],
    ["length", "length"],
    ["max_tokens", "length"],
    ["model_length", "length"],
    ["tool_calls", "tool_use"],
    ["tool_use", "tool_use"],
    ["function_call", "tool_use"],
    ["content_filter", "content_filter"],
    ["safety", "content_filter"],
    ["guardrail_intervened", "content_filter"],
    ["content_filtered", "content_filter"],
    ["recitation", "content_filter"],
    ["blocklist", "content_filter"],
    ["error", "error"],
  ]);

/**
 * Read an own data property without invoking a getter.
 * Does not walk the prototype chain.
 */
function ownDataProperty(
  obj: unknown,
  key: string,
): unknown {
  try {
    if (
      obj === null ||
      (typeof obj !== "object" && typeof obj !== "function")
    ) {
      return undefined;
    }

    const descriptor = Object.getOwnPropertyDescriptor(obj, key);

    if (!descriptor || !("value" in descriptor)) {
      return undefined;
    }

    return descriptor.value;
  } catch {
    return undefined;
  }
}

export function normalizeStopReason(value: unknown): StopReason | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const text: unknown =
    typeof value === "object"
      ? ownDataProperty(value, "name")
      : value;

  if (typeof text !== "string") return "other";

  const last = text
    .slice(text.lastIndexOf(".") + 1)
    .trim()
    .toLowerCase();

  if (last === "") return undefined;

  return STOP_MAP.get(last) ?? "other";
}

// ── Exceptions → category, class name, code ────────────────────────────

export interface ErrorInfo {
  category: ErrorCategory;
  exception_class?: string;
  code?: string;
  retryable: boolean;
}

export type ErrorContext = "llm" | "tool" | "internal";

/**
 * Read only own data properties.
 *
 * Never invokes getters and never reads inherited properties.
 * This deliberately favours privacy over inspecting arbitrary objects.
 */
function peek(obj: unknown, key: string): unknown {
  return ownDataProperty(obj, key);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function httpStatus(err: unknown): number | undefined {
  const candidates: unknown[] = [
    peek(err, "status"),
    peek(err, "statusCode"),
    peek(err, "status_code"),
    peek(err, "httpStatus"),
    peek(err, "http_status"),
  ];

  const response = peek(err, "response");

  candidates.push(
    peek(response, "status"),
    peek(response, "statusCode"),
    peek(response, "status_code"),
  );

  const metadata = peek(err, "$metadata");

  candidates.push(peek(metadata, "httpStatusCode"));

  for (const candidate of candidates) {
    const status = safeInt(candidate, 599, 100);

    if (status !== undefined) return status;
  }

  return undefined;
}

/** Accept only provider codes from a fixed, safe vocabulary. */
function providerCode(err: unknown): string | undefined {
  const found: unknown[] = [
    peek(err, "code"),
    peek(err, "type"),
    peek(err, "name"),
  ];

  for (const key of ["body", "error"]) {
    const body = peek(err, key);

    if (!isPlainRecord(body)) continue;

    const nestedError = peek(body, "error");

    const inner = isPlainRecord(nestedError)
      ? nestedError
      : body;

    found.push(
      peek(inner, "code"),
      peek(inner, "type"),
    );
  }

  const response = peek(err, "response");
  const awsError = peek(response, "Error");

  if (isPlainRecord(awsError)) {
    found.push(peek(awsError, "Code"));
  }

  for (const candidate of found) {
    if (
      typeof candidate === "string" &&
      SAFE_ERROR_CODES.has(candidate)
    ) {
      return candidate;
    }
  }

  return undefined;
}

function categoryFromStatus(
  status: number,
): ErrorCategory | undefined {
  if (status === 401 || status === 403) return "auth";
  if (status === 408 || status === 504) return "timeout";
  if (status === 429) return "rate_limit";

  if ([400, 404, 409, 413, 422].includes(status)) {
    return "validation";
  }

  if (status >= 500 && status <= 599) {
    return "provider_error";
  }

  return undefined;
}

/**
 * Obtain a class name from the prototype's own constructor data property.
 * No instance properties, error messages or accessor properties are read.
 */
function exceptionClassName(err: unknown): string | undefined {
  try {
    if (!isPlainRecord(err)) return undefined;

    const prototype = Object.getPrototypeOf(err);

    if (!prototype || typeof prototype !== "object") {
      return undefined;
    }

    const constructor = ownDataProperty(prototype, "constructor");

    if (typeof constructor !== "function") {
      return undefined;
    }

    const name = ownDataProperty(constructor, "name");

    return isSafeClassName(name) ? name : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Classify using only safe, fixed identifiers.
 * Never reads message, stack, cause, args or arguments.
 */
function categoryFromName(err: unknown): ErrorCategory | undefined {
  const className = exceptionClassName(err) ?? "";

  // Only inspect own data properties for explicit name/code identifiers.
  const explicitName = peek(err, "name");
  const explicitCode = peek(err, "code");

  const identifiers = [
    className,
    ...(typeof explicitName === "string" ? [explicitName] : []),
    ...(typeof explicitCode === "string" ? [explicitCode] : []),
  ];

  const joined = identifiers.join(" ").toLowerCase();

  if (/timeout|timedout|etimedout|esockettimedout/.test(joined)) {
    return "timeout";
  }

  if (/ratelimit|throttl|toomanyrequests/.test(joined)) {
    return "rate_limit";
  }

  if (/authentication|unauthorized|forbidden|permissiondenied|accessdenied/.test(joined)) {
    return "auth";
  }

  if (/connectionerror|connecterror|networkerror|dnserror|sslerror|socketerror|brokenpipe|connectionreset|econnreset|econnrefused|enotfound|eai_again|epipe|econnaborted/.test(joined)) {
    return "network";
  }

  const validationClasses = new Set([
    "TypeError",
    "RangeError",
    "SyntaxError",
    "URIError",
  ]);

  if (
    joined.includes("validation") ||
    identifiers.some((name) => validationClasses.has(name))
  ) {
    return "validation";
  }

  return undefined;
}

/**
 * Reduce a thrown value to operational metadata.
 *
 * The exception's message, stack, cause, args and arguments are never read.
 */
export function categorizeException(
  err: unknown,
  context: ErrorContext = "internal",
): ErrorInfo {
  const status = httpStatus(err);

  let category: ErrorCategory | undefined =
    (status !== undefined ? categoryFromStatus(status) : undefined) ??
    categoryFromName(err);

  if (category === undefined) {
    category =
      context === "llm"
        ? "provider_error"
        : context === "tool"
          ? "tool_error"
          : "unknown";
  } else if (
    category === "validation" &&
    context === "tool" &&
    status === undefined
  ) {
    category = "tool_error";
  }

 const exceptionClass = isPlainRecord(err)
  ? exceptionClassName(err) ?? "Exception"
  : undefined;
  const code = status !== undefined
    ? String(status)
    : providerCode(err);

  const result: ErrorInfo = {
    category,
    retryable:
      category === "timeout" ||
      category === "rate_limit" ||
      category === "network" ||
      (
        status !== undefined &&
        (status === 429 || (status >= 500 && status <= 599))
      ),
  };

  if (exceptionClass) {
    result.exception_class = exceptionClass;
  }

  if (code) {
    result.code = code;
  }

  return result;
}
