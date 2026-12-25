/**
 * Which run, and which span, is active in the current async context.
 *
 * AsyncLocalStorage follows the logical flow of `await`s, so a model call made
 * inside a tool resolves to that tool's span as its parent even when many
 * runs interleave.
 */

import { AsyncLocalStorage } from "node:async_hooks";
import type { Run } from "./run";

export interface Frame {
  run: Run;
  spanId: string;
}

export const frames = new AsyncLocalStorage<Frame>();

export function currentFrame(): Frame | undefined {
  return frames.getStore();
}

export function currentRun(): Run | undefined {
  return frames.getStore()?.run;
}
