/**
 * Provider wrappers: record each model call's metadata and nothing else.
 *
 * What is read: the model name, token counts, the stop reason, how many tools
 * were offered and how many tool calls the model asked for. What is never
 * read: messages, system prompts, model text, tool arguments. A test scans
 * this file for those property names.
 *
 * Rules every wrapper follows:
 *  - never throw into the developer's code because of telemetry;
 *  - always re-throw the provider's own error untouched;
 *  - record a call once, even if a client is wrapped twice.
 *
 * Not covered yet: streaming responses (nothing is read from a stream).
 */

import { Kivviq } from "./client";
import { asNumber, countItems, getField, type LlmMetadata } from "./normalize";
import { debug, describeError } from "./logger";

type Extract = {
  provider: string;
  /** Optional: decide the provider label from the client (OpenAI-compatible services). */
  providerFor?: (client: unknown) => string;
  fromRequest: (args: unknown[]) => LlmMetadata;
  fromResponse: (res: unknown) => LlmMetadata;
};

const WRAPPED = Symbol.for("kivviq.wrapped");

/** Replace `target[...path]` on a client instance with a recording version. */
function instrument<T>(target: T, path: string[], ex: Extract): T {
  const parent = path.slice(0, -1).reduce<any>((o, k) => o?.[k], target);
  const key = path[path.length - 1];
  const original = parent?.[key];
  if (typeof original !== "function" || original[WRAPPED]) return target;

  const wrapper = async function (this: unknown, ...args: unknown[]) {
    const run = Kivviq.currentRun();
    if (!run) return original.apply(this, args);

    let provider = ex.provider;
    try {
      if (ex.providerFor) provider = ex.providerFor(target);
    } catch {
      /* keep the default */
    }
    const startedAt = Date.now();
    const startedPerf = performance.now();
    let result: unknown;
    let error: unknown;
    let failed = false;
    try {
      result = await original.apply(this, args);
      return result;
    } catch (e) {
      failed = true;
      error = e;
      throw e; // the provider's own error always reaches the developer
    } finally {
      try {
        let meta: LlmMetadata = {};
        try {
          meta = { ...ex.fromRequest(args) };
          if (!failed) {
            for (const [k, v] of Object.entries(ex.fromResponse(result))) {
              if (v !== undefined && v !== null) (meta as Record<string, unknown>)[k] = v;
            }
          }
        } catch (e) {
          debug(`could not read call metadata: ${describeError(e)}`);
        }
        run.recordLlmCall({ model: undefined, ...meta, provider, startedAt, startedPerf, error, failed });
      } catch {
        /* telemetry must never break the call */
      }
    }
  };
  (wrapper as unknown as Record<symbol, unknown>)[WRAPPED] = true;
  parent[key] = wrapper;
  return target;
}

export function wrapAnthropic<T>(client: T): T {
  return instrument(client, ["messages", "create"], {
    provider: "anthropic",
    fromRequest: (args) => ({
      model: getField(args[0], "model"),
      toolsAvailableCount: countItems(getField(args[0], "tools")),
    }),
    fromResponse: (r) => {
      const blocks = getField(r, "content"); // READS ONLY block types, to count tool requests
      const requested = Array.isArray(blocks) ? blocks.filter((b) => getField(b, "type") === "tool_use").length : undefined;
      const usage = getField(r, "usage");
      return {
        model: getField(r, "model"),
        toolCallsRequestedCount: requested,
        tokensIn: getField(usage, "input_tokens"),
        tokensOut: getField(usage, "output_tokens"),
        stopReason: getField(r, "stop_reason"),
      };
    },
  });
}

const COMPATIBLE_HOSTS: Record<string, string> = {
  "api.deepseek.com": "deepseek",
  "api.mistral.ai": "mistral",
  "api.groq.com": "groq",
  "api.together.xyz": "together",
  "api.fireworks.ai": "fireworks",
  "openrouter.ai": "openrouter",
  "api.x.ai": "xai",
  "api.perplexity.ai": "perplexity",
};

/** Label the provider from an OpenAI client's base URL. Defaults to "openai". */
export function providerFromBaseUrl(baseUrl: unknown): string {
  try {
    const u = new URL(String(baseUrl));
    if (Object.prototype.hasOwnProperty.call(COMPATIBLE_HOSTS, u.hostname)) return COMPATIBLE_HOSTS[u.hostname];
    if (u.port === "11434") return "ollama";
    if (u.hostname.endsWith(".openai.azure.com")) return "azure_openai";
  } catch {
    /* not a URL */
  }
  return "openai";
}

export function wrapOpenAI<T>(client: T): T {
  return instrument(client, ["chat", "completions", "create"], {
    provider: "openai",
    providerFor: (c) => providerFromBaseUrl(getField(c, "baseURL")),
    fromRequest: (args) => ({
      model: getField(args[0], "model"),
      toolsAvailableCount: countItems(getField(args[0], "tools")),
    }),
    fromResponse: (r) => {
      const choices = getField(r, "choices");
      const first = Array.isArray(choices) ? choices[0] : undefined;
      const usage = getField(r, "usage");
      return {
        model: getField(r, "model"),
        // READS ONLY the length of the tool-call list
        toolCallsRequestedCount: countItems(getField(getField(first, "message"), "tool_calls")),
        tokensIn: getField(usage, "prompt_tokens"),
        tokensOut: getField(usage, "completion_tokens"),
        stopReason: getField(first, "finish_reason"),
      };
    },
  });
}

/** For the `@google/genai` client (`ai.models.generateContent`). */
export function wrapGemini<T>(client: T): T {
  return instrument(client, ["models", "generateContent"], {
    provider: "gemini",
    fromRequest: (args) => ({
      model: getField(args[0], "model"),
      toolsAvailableCount: countItems(getField(getField(args[0], "config"), "tools")),
    }),
    fromResponse: (r) => {
      const usage = getField(r, "usageMetadata");
      const candidates = getField(r, "candidates");
      const first = Array.isArray(candidates) ? candidates[0] : undefined;
      return {
        model: getField(r, "modelVersion"),
        toolCallsRequestedCount: countItems(getField(r, "functionCalls")),
        tokensIn: asNumber(getField(usage, "promptTokenCount")),
        tokensOut: asNumber(getField(usage, "candidatesTokenCount")),
        stopReason: getField(first, "finishReason"),
      };
    },
  });
}
