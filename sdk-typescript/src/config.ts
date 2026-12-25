/** SDK constants. */

export const DEFAULT_BACKEND_URL = "https://kivviq.ethiodeploy.app";

/** Telemetry endpoint. Batches are idempotent (every event has an id), so a failed batch may be sent twice. */
export const TELEMETRY_PATH = "/api/v1/telemetry/batch";
export const SCHEMA_VERSION = 1;

export const REQUEST_TIMEOUT_MS = 5000;
export const RETRY_DELAY_MS = 500;

/** Events per request, at most (the contract allows 100). */
export const MAX_BATCH_EVENTS = 100;
/** Flush in the background once this many events are waiting. */
export const FLUSH_AT_EVENTS = 50;
/**
 * The backend refuses bodies of 64 KB or more. Stay clearly under it.
 * Counted in bytes of the serialised JSON body.
 */
export const MAX_BODY_BYTES = 60 * 1024;

export const SDK_LANGUAGE = "typescript";
export const SDK_VERSION = "0.3.0";
