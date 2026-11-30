// One shape for every provider, so analysis never cares which SDK made the call.
export interface LlmPayload {
  provider: string;
  model: string | null;
  system_prompt: string | null;
  messages: unknown[];
  tools_available: { name: string; description?: string }[];
  tool_calls_requested: { id?: string; name: string; arguments: unknown }[];
  response: string | null;
  tokens_in: number | null;
  tokens_out: number | null;
  tokens_total: number | null;
  duration_ms: number;
  stop_reason: string | null;
  error: { type: string; message: string } | null;
}

const LIMIT = 8000;
const BINARY = new Set(["image", "audio", "document", "image_url", "input_audio"]);

export function clip(value: unknown, limit = LIMIT): string {
  const s = typeof value === "string" ? value : safeJson(value);
  return s.length <= limit ? s : `${s.slice(0, limit)}… [truncated ${s.length - limit} chars]`;
}

function safeJson(v: unknown): string {
  try { return JSON.stringify(v) ?? String(v); } catch { return String(v); }
}

function clipContent(content: unknown): unknown {
  if (typeof content === "string") return clip(content);
  if (Array.isArray(content)) {
    return content.map((b) => {
      if (b && typeof b === "object" && BINARY.has((b as any).type)) {
        return { type: (b as any).type, omitted: true };
      }
      return typeof b === "string" ? clip(b) : clipObj(b);
    });
  }
  return clipObj(content);
}

function clipObj(o: unknown): unknown {
  if (o && typeof o === "object") {
    const s = safeJson(o);
    return s.length > LIMIT ? clip(s) : JSON.parse(s);
  }
  return o;
}

export function clipMessages(messages: unknown): unknown[] {
  if (!Array.isArray(messages)) return [];
  return messages.slice(-50).map((m: any) => ({
    role: m?.role ?? null,
    content: clipContent(m?.content),
  }));
}

export function describeTools(tools: unknown): { name: string; description?: string }[] {
  if (!Array.isArray(tools)) return [];
  const out: { name: string; description?: string }[] = [];
  for (const t of tools as any[]) {
    if (t?.function_declarations || t?.functionDeclarations) {
      for (const d of t.function_declarations ?? t.functionDeclarations) {
        out.push({ name: String(d.name), description: d.description });
      }
    } else if (t?.function?.name) {
      out.push({ name: String(t.function.name), description: t.function.description });
    } else if (t?.name) {
      out.push({ name: String(t.name), description: t.description });
    }
  }
  return out;
}

export function buildLlmPayload(p: Partial<LlmPayload> & { provider: string; error?: unknown }): LlmPayload {
  const e: any = p.error;
  const tin = p.tokens_in ?? null;
  const tout = p.tokens_out ?? null;
  return {
    provider: p.provider,
    model: p.model ?? null,
    system_prompt: p.system_prompt == null ? null : clip(p.system_prompt),
    messages: p.messages ?? [],
    tools_available: p.tools_available ?? [],
    tool_calls_requested: p.tool_calls_requested ?? [],
    response: p.response == null ? null : clip(p.response),
    tokens_in: tin,
    tokens_out: tout,
    tokens_total: tin == null && tout == null ? null : (tin ?? 0) + (tout ?? 0),
    duration_ms: p.duration_ms ?? 0,
    stop_reason: p.stop_reason ?? null,
    error: e ? { type: e?.name ?? "Error", message: clip(e?.message ?? String(e), 500) } : null,
  };
}
