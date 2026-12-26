/**
 * Where the SDK talks about itself.
 *
 * Messages are fixed strings. A value the SDK rejected, or text from an
 * exception, is never put into a log line: it may be exactly the private text
 * Kivviq exists to keep out. Output goes to stderr so a host application's
 * stdout stays clean. Debug lines appear only when KIVVIQ_LOG=debug.
 */

function write(level: string, message: string): void {
  try {
    process.stderr.write(`kivviq ${level}: ${message}\n`);
  } catch {
    /* logging must never throw */
  }
}

export function debug(message: string): void {
  try {
    if (process.env.KIVVIQ_LOG === "debug") write("debug", message);
  } catch {
    /* ignore */
  }
}

export function warn(message: string): void {
  write("warning", message);
}

const warned = new Set<string>();

/** Warn once per kind, so a loop cannot flood the log. */
export function warnOnce(kind: string, message: string): void {
  if (warned.has(kind)) return;
  warned.add(kind);
  warn(message);
}

/** @internal for tests */
export function _resetWarned(): void {
  warned.clear();
}

/** The name of a thrown value's class, for debug lines. Never its message. */
export function describeError(err: unknown): string {
  try {
    if (err && typeof err === "object") {
      const name = Object.getPrototypeOf(err)?.constructor?.name;
      if (typeof name === "string" && /^[A-Za-z_][A-Za-z0-9_]{0,79}$/.test(name)) return name;
    }
  } catch {
    /* ignore */
  }
  return "error";
}
