import { Kivviq } from "./client";
import { buildLlmPayload, clipMessages, describeTools } from "./normalize";

type Extract = {
  provider: string;
  /** Optional: decide the provider label from the client (OpenAI-compatible services). */
  providerFor?: (client: any) => string;
  request: (args: any[]) => Record<string, unknown>;
  response: (res: any) => Record<string, unknown>;
};

/** Replace `target[method]` on a client instance with a recording version. */
function instrument(target: any, path: string[], ex: Extract) {
  const parent = path.slice(0, -1).reduce((o, k) => o?.[k], target);
  const key = path[path.length - 1];
  const original = parent?.[key];
  if (typeof original !== "function") return target;

  parent[key] = async function (this: any, ...args: any[]) {
    const run = Kivviq.currentRun();
    let provider = ex.provider;
    try { if (ex.providerFor) provider = ex.providerFor(target); } catch { /* keep default */ }
    const t0 = Date.now();
    let result: any, error: unknown;
    try {
      result = await original.apply(this, args);
      return result;
    } catch (e) {
      error = e;
      throw e; // the provider's own error always reaches the developer
    } finally {
      if (run) {
        try {
          const req = ex.request(args);
          const res = error ? {} : ex.response(result);
          const payload = buildLlmPayload({
            provider, ...req, ...res,
            duration_ms: Date.now() - t0, error,
          } as any);
          await run.event("LLM_CALL", `${provider}/${payload.model ?? "unknown"}`, payload as any);
        } catch { /* telemetry must never break the call */ }
      }
    }
  };
  return target;
}

export function wrapAnthropic<T>(client: T): T {
  return instrument(client, ["messages", "create"], {
    provider: "anthropic",
    request: ([a = {}]) => ({
      model: a.model,
      system_prompt: typeof a.system === "string" ? a.system
        : Array.isArray(a.system) ? a.system.map((b: any) => b?.text ?? "").join("\n") : null,
      messages: clipMessages(a.messages),
      tools_available: describeTools(a.tools),
    }),
    response: (r) => ({
      response: (r?.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join(""),
      tool_calls_requested: (r?.content ?? []).filter((b: any) => b.type === "tool_use")
        .map((b: any) => ({ id: b.id, name: b.name, arguments: b.input })),
      tokens_in: r?.usage?.input_tokens ?? null,
      tokens_out: r?.usage?.output_tokens ?? null,
      stop_reason: r?.stop_reason ?? null,
    }),
  }) as T;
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
    if (COMPATIBLE_HOSTS[u.hostname]) return COMPATIBLE_HOSTS[u.hostname];
    if (u.port === "11434") return "ollama";
    if (u.hostname.endsWith(".openai.azure.com")) return "azure-openai";
  } catch { /* not a URL */ }
  return "openai";
}

export function wrapOpenAI<T>(client: T): T {
  return instrument(client, ["chat", "completions", "create"], {
    provider: "openai",
    providerFor: (c) => providerFromBaseUrl(c?.baseURL),
    request: ([a = {}]) => {
      const msgs: any[] = a.messages ?? [];
      const sys = msgs.find((m) => m.role === "system" || m.role === "developer");
      return {
        model: a.model,
        system_prompt: sys && typeof sys.content === "string" ? sys.content : null,
        messages: clipMessages(msgs.filter((m) => m !== sys)),
        tools_available: describeTools(a.tools),
      };
    },
    response: (r) => {
      const choice = r?.choices?.[0];
      return {
        model: r?.model,
        response: choice?.message?.content ?? null,
        tool_calls_requested: (choice?.message?.tool_calls ?? []).map((t: any) => {
          let args: unknown = t.function?.arguments;
          try { args = JSON.parse(args as string); } catch { /* keep raw string */ }
          return { id: t.id, name: t.function?.name, arguments: args };
        }),
        tokens_in: r?.usage?.prompt_tokens ?? null,
        tokens_out: r?.usage?.completion_tokens ?? null,
        stop_reason: choice?.finish_reason ?? null,
      };
    },
  }) as T;
}

/** For the `@google/genai` client (`ai.models.generateContent`). */
export function wrapGemini<T>(client: T): T {
  return instrument(client, ["models", "generateContent"], {
    provider: "gemini",
    request: ([a = {}]) => {
      const c = a.contents;
      const messages = typeof c === "string" ? [{ role: "user", content: c }]
        : Array.isArray(c) ? c.map((m: any) => ({
            role: m?.role ?? "user",
            content: (m?.parts ?? []).map((p: any) => p?.text ?? "").join(""),
          })) : [];
      const si = a.config?.systemInstruction;
      return {
        model: a.model,
        system_prompt: typeof si === "string" ? si : null,
        messages: clipMessages(messages),
        tools_available: describeTools(a.config?.tools),
      };
    },
    response: (r) => ({
      response: r?.text ?? null,
      tool_calls_requested: (r?.functionCalls ?? []).map((f: any) => ({ id: f.id, name: f.name, arguments: f.args })),
      tokens_in: r?.usageMetadata?.promptTokenCount ?? null,
      tokens_out: r?.usageMetadata?.candidatesTokenCount ?? null,
      stop_reason: r?.candidates?.[0]?.finishReason ?? null,
      model: r?.modelVersion,
    }),
  }) as T;
}
