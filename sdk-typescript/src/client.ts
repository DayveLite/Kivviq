import { AsyncLocalStorage } from "node:async_hooks";

export interface KivviqOptions {
  apiKey?: string;
  backendUrl?: string;
  timeoutMs?: number;
  /** Called when telemetry fails. Defaults to silent: tracing must never break your agent. */
  onError?: (err: unknown) => void;
}

// Must match the backend schema exactly: anything else is rejected with a 422.
export type EventType = "LLM_CALL" | "TOOL_CALL" | "USER_INPUT" | "OUTPUT" | "ERROR";

export class Run {
  constructor(private client: Kivviq, readonly id: string | null) {}

  log(message: string, extra?: Record<string, unknown>): Promise<void> {
    return this.event("USER_INPUT", "log", { message, ...extra });
  }

  event(type: EventType, name: string, payload: Record<string, unknown> = {}): Promise<void> {
    return this.client._postEvent(this.id, type, name, payload);
  }

  end(status: "success" | "error" = "success", errorMessage?: string): Promise<void> {
    return this.client._endRun(this.id, status, errorMessage);
  }
}

const current = new AsyncLocalStorage<Run>();

export class Kivviq {
  private apiKey: string;
  private base: string;
  private timeoutMs: number;
  private onError: (e: unknown) => void;

  constructor(opts: KivviqOptions = {}) {
    const key = opts.apiKey ?? process.env.KIVVIQ_API_KEY;
    if (!key) throw new Error("Kivviq: apiKey is required (or set KIVVIQ_API_KEY)");
    this.apiKey = key;
    this.base = (opts.backendUrl ?? process.env.KIVVIQ_BACKEND_URL ?? "https://kivviq.ethiodeploy.app").replace(/\/+$/, "");
    this.timeoutMs = opts.timeoutMs ?? 5000;
    this.onError = opts.onError ?? (() => {});
  }

  /** The run active in the current async context, if any. */
  static currentRun(): Run | undefined {
    return current.getStore();
  }

  async startRun(name: string, metadata?: Record<string, unknown>): Promise<Run> {
    const res = await this.request("POST", "/api/v1/runs", { name, metadata });
    return new Run(this, res?.id ?? null);
  }

  /** Wrap a function so every call becomes a run. Errors are recorded and re-thrown. */
  trace<A extends unknown[], R>(name: string, fn: (...args: A) => R | Promise<R>) {
    return async (...args: A): Promise<R> => {
      const run = await this.startRun(name);
      try {
        const out = await current.run(run, () => fn(...args));
        await run.end("success");
        return out;
      } catch (err: any) {
        await run.event("ERROR", "error", { error_type: err?.name ?? "Error", message: String(err?.message ?? err) });
        await run.end("error", String(err?.message ?? err));
        throw err;
      }
    };
  }

  /** @internal */
  async _postEvent(runId: string | null, type: EventType, name: string, payload: Record<string, unknown>) {
    if (!runId) return;
    await this.request("POST", `/api/v1/runs/${runId}/events`, { type, name, payload });
  }

  /** @internal */
  async _endRun(runId: string | null, status: string, errorMessage?: string) {
    if (!runId) return;
    await this.request("PATCH", `/api/v1/runs/${runId}`, { status, error_message: errorMessage });
  }

  private async request(method: string, path: string, body: unknown): Promise<any> {
    try {
      const res = await fetch(this.base + path, {
        method,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!res.ok) throw new Error(`Kivviq backend returned ${res.status}`);
      return await res.json().catch(() => null);
    } catch (err) {
      this.onError(err);
      return null;
    }
  }
}
