/**
 * Small helpers for reading provider SDK objects.
 *
 * The wrappers read only operational numbers and names from a provider's
 * request and response: the model name, token counts, the stop reason and how
 * many tools were offered or requested. They do not read messages, prompts,
 * completions or tool arguments. There is nothing in this module that could
 * carry them out.
 */

/** Read a field from an object. Anything else, or a throwing getter, gives undefined. */
export function getField(obj: unknown, name: string): unknown {
  try {
    if (obj === null || obj === undefined || typeof obj !== "object") return undefined;
    return (obj as Record<string, unknown>)[name];
  } catch {
    return undefined;
  }
}

/** How many items a list holds. The items themselves are never looked at. */
export function countItems(value: unknown): number | undefined {
  return Array.isArray(value) ? value.length : undefined;
}

/** A number, or undefined. */
export function asNumber(value: unknown): number | undefined {
  return typeof value === "number" ? value : undefined;
}

/** What the wrappers pass to Run.recordLlmCall. Only counts and names. */
export interface LlmMetadata {
  model?: unknown;
  toolsAvailableCount?: number;
  tokensIn?: unknown;
  tokensOut?: unknown;
  stopReason?: unknown;
  toolCallsRequestedCount?: number;
}
