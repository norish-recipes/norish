import { createLogger } from "@norish/shared-server/logger";

type SourceListener = (recipeId: string) => Promise<void>;

const log = createLogger("recipe-sources");
const sourceListener = Symbol.for("norish:recipe-source-written");
const listeners = globalThis as { [sourceListener]?: SourceListener };

/** The queue listens for committed sources across imports, copies and edits. */
export function onRecipeSourceWritten(listener: SourceListener | undefined): void {
  listeners[sourceListener] = listener;
}

export function announceSource(recipeId: string): void {
  void listeners[sourceListener]?.(recipeId).catch((err: unknown) => {
    log.warn({ err, recipeId }, "Could not queue site icon");
  });
}
