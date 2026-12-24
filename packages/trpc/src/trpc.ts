import type { OpenApiMeta } from "trpc-to-openapi";
import { initTRPC } from "@trpc/server";
import superjson from "superjson";

import type { Context } from "./context";
import { OtherHouseholdWriteError } from "./household-write";
import { trpcLogger } from "./logger";
import { RefusalError } from "./refusal";

const t = initTRPC
  .context<Context>()
  .meta<OpenApiMeta>()
  .create({
    transformer: superjson,
    errorFormatter({ shape, error }) {
      return {
        ...shape,
        data: {
          ...shape.data,
          // The apps' Outbox parks such a write for the user to send or discard, never retries it.
          ...(error.cause instanceof OtherHouseholdWriteError ? { otherHousehold: true } : {}),
          // A refusal names its code, so no client reads which one it was from the sentence.
          ...(error.cause instanceof RefusalError ? { refusal: error.cause.refusal } : {}),
        },
      };
    },
  });

/** Speech holds what a member said: its answers are never stored and its errors logged without words. */
export const isSpeech = (path: string): boolean => path.startsWith("speech.");

const loggerMiddleware = t.middleware(async ({ ctx, path, type, next }) => {
  const start = Date.now();

  const result = await next();

  const durationMs = Date.now() - start;
  const userId = ctx.user?.id;

  if (result.ok) {
    trpcLogger.success(path, type, userId, durationMs);
  } else {
    const error = result.error;

    // An unreadable body's error quotes the body.
    const message = isSpeech(path) ? undefined : error.message;

    trpcLogger.error(path, type, userId, durationMs, error.code, message);
  }

  return result;
});

export const router = t.router;
/**
 * Build a direct caller for a router. Exported so a test can drive the real
 * procedures — middleware, input parsing and all — rather than re-implementing
 * them beside the thing it is meant to be checking.
 */
export const createCallerFactory = t.createCallerFactory;
export const publicProcedure = t.procedure.use(loggerMiddleware);
export const middleware = t.middleware;
export const mergeRouters = t.mergeRouters;
