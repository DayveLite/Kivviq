/**
 * Kivviq: the entry point.
 *
 *     const kivviq = new Kivviq({ apiKey: process.env.KIVVIQ_API_KEY });
 *     const agent = kivviq.trace("support-agent", async (q: string) => { ... });
 */

import { DEFAULT_BACKEND_URL } from "./config";
import { currentRun, frames } from "./context";
import { debug, describeError } from "./logger";
import { isAbort, Run } from "./run";
import { Transport } from "./transport";

export interface KivviqOptions {
  /** Your kvq_ key. Defaults to the KIVVIQ_API_KEY environment variable. */
  apiKey?: string;
  /** Defaults to KIVVIQ_BACKEND_URL, then the hosted backend. */
  backendUrl?: string;
  /** A plain label such as "production". Defaults to KIVVIQ_ENVIRONMENT. */
  environment?: string;
  /** Per-request timeout in milliseconds. Default 5000. */
  timeoutMs?: number;
  /** Wait before the single retry, in milliseconds. Default 500. */
  retryDelayMs?: number;
}

let defaultClient: Kivviq | undefined;

/** @internal The client the standalone trace() uses. Cleared by tests. */
export function _setDefaultClient(client: Kivviq | undefined): void {
  defaultClient = client;
}

function isThenable(v: unknown): v is PromiseLike<unknown> {
  return (
    v !== null &&
    (typeof v === "object" || typeof v === "function") &&
    typeof (v as { then?: unknown }).then === "function"
  );
}

export class Kivviq {
  private readonly transport: Transport;
  private readonly environment: string | undefined;
  private readonly pending = new Set<Promise<unknown>>();

  constructor(opts: KivviqOptions = {}) {
    const key = (opts.apiKey ?? process.env.KIVVIQ_API_KEY ?? "").trim();
    if (!key) throw new Error("Kivviq: apiKey is required (or set KIVVIQ_API_KEY)");
    this.environment = opts.environment || process.env.KIVVIQ_ENVIRONMENT || undefined;
    this.transport = new Transport({
      apiKey: key,
      backendUrl: opts.backendUrl ?? process.env.KIVVIQ_BACKEND_URL ?? DEFAULT_BACKEND_URL,
      timeoutMs: opts.timeoutMs,
      retryDelayMs: opts.retryDelayMs,
    });
    defaultClient = this;
    debug("initialised");
  }

  /** The run active in the current async context, if any. */
  static currentRun(): Run | undefined {
    return currentRun();
  }

  /**
   * Start a new agent run.
   *
   * `name` is a plain label for the agent, such as "support-agent" (letters,
   * digits, _ . : / -, up to 64 characters). Anything else is recorded as
   * "unknown". Nothing is sent until the run ends, so this never waits on the
   * network and never fails because Kivviq is unreachable.
   */
  startRun(name: string): Run {
    return new Run(this.transport, name, this.environment);
  }

  /**
   * Wrap a function so every call becomes one run (sync or async).
   *
   * Records the run's timing, model and tool names, token counts and error
   * categories. It never records the arguments, the return value, what any
   * model said or what any tool received or returned. The function's own
   * exceptions are always re-thrown, and it runs normally if Kivviq is
   * unreachable. For a sync function the run is sent in the background; call
   * `await kivviq.flush()` before a short-lived process exits.
   */
  trace<A extends unknown[], R>(name: string, fn: (...args: A) => R): (...args: A) => R {
    const self = this;
    return function (this: unknown, ...args: A): R {
      const run = self.startRun(name);
      const finish = (error: unknown, failed: boolean): Promise<boolean> =>
        failed ? run.end(isAbort(error) ? "cancelled" : "error", error) : run.end("success");

      let result: R;
      try {
        result = frames.run({ run, spanId: run.rootSpanId }, () => fn.apply(this, args));
      } catch (err) {
        self.track(finish(err, true));
        throw err;
      }
      if (isThenable(result)) {
        return result.then(
          async (value) => {
            await self.track(finish(undefined, false));
            return value;
          },
          async (err: unknown) => {
            await self.track(finish(err, true));
            throw err;
          },
        ) as R;
      }
      self.track(finish(undefined, false));
      return result;
    };
  }

  /** Wait for runs that were sent in the background (sync traced functions). Never rejects. */
  async flush(): Promise<void> {
    try {
      await Promise.all([...this.pending]);
    } catch (err) {
      debug(`flush failed: ${describeError(err)}`);
    }
  }

  private track<T>(p: Promise<T>): Promise<T> {
    this.pending.add(p);
    void p.finally(() => this.pending.delete(p));
    return p;
  }
}

/**
 * Standalone trace(): uses the most recently created Kivviq client, or one
 * built from KIVVIQ_API_KEY. With neither, the function simply runs untraced.
 */
export function trace<A extends unknown[], R>(name: string, fn: (...args: A) => R): (...args: A) => R {
  return function (this: unknown, ...args: A): R {
    let client = defaultClient;
    if (!client && process.env.KIVVIQ_API_KEY) {
      try {
        client = new Kivviq();
      } catch {
        client = undefined;
      }
    }
    if (!client) return fn.apply(this, args);
    return client.trace(name, fn).apply(this, args);
  };
}

/**
 * Standalone tool(): record a function as a tool call on the run that is
 * active when it is called. Outside a run the function simply runs.
 *
 *     const search = tool("web_search", async (query: string) => { ... });
 */
export function tool<A extends unknown[], R>(name: string, fn: (...args: A) => R): (...args: A) => R {
  return function (this: unknown, ...args: A): R {
    const run = currentRun();
    if (!run) return fn.apply(this, args);
    return run.withTool(name, () => fn.apply(this, args));
  };
}
