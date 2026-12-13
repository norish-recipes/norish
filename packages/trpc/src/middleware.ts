import { TRPCError } from "@trpc/server";

import type { RecipeListContext } from "@norish/db";
import type { CatalogueActor } from "@norish/shared-server/ingredients/catalogue";
import type { HouseholdWithUsersNamesDto, User } from "@norish/shared/contracts";
import type { ShareLinkDto } from "@norish/shared/contracts/dto/share-links";
import type { OperationId } from "@norish/shared/contracts/realtime/envelope";
import { isUserServerAdmin } from "@norish/db";
import {
  isPrimaryKeyCollision,
  isRetryableConflict,
} from "@norish/db/repositories/constraint-violation";
import { ForeignHouseholdReferenceError } from "@norish/db/repositories/household-rows";
import { getActiveShareLinkByToken } from "@norish/db/repositories/share-links";
import { getCachedHouseholdForUser } from "@norish/shared-server/cache/household";
import { runWithOperationContext } from "@norish/shared-server/lib/operation-context";
import { ResolveShareLinkInputSchema } from "@norish/shared/contracts/zod/share-links";
import { PantryAmountTooLargeError } from "@norish/shared/lib/pantry";

import type { Context } from "./context";
import { guardDemoProcedure } from "./demo-mode";
import { assertWriteHousehold } from "./household-write";
import { withIdempotency } from "./idempotency-middleware";
import { middleware, publicProcedure } from "./trpc";

function signedInUser(ctx: Context): User {
  if (!ctx.user) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "You must be logged in to access this resource",
    });
  }

  return ctx.user;
}

/**
 * Middleware that enforces authentication and provides full context:
 * - User authentication
 * - Household resolution
 */
const withAuth = middleware(async ({ ctx, next }) => {
  const user = signedInUser(ctx);

  const household = ctx.household ?? (await getCachedHouseholdForUser(user.id));

  // Every account has a household; none means the account was deleted mid-session.
  if (!household) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Your account no longer exists" });
  }
  // Made before a move, it would land in the household the caller is in now.
  assertWriteHousehold(ctx.writeHousehold, household.id);

  const isServerAdmin = user.isServerAdmin ?? false;

  const operationId = ctx.operationId ?? undefined;

  return runWithOperationContext({ operationId }, () =>
    next({
      ctx: {
        ...ctx,
        user,
        household,
        householdId: household.id,
        isServerAdmin,
        operationId: ctx.operationId ?? null,
      },
    })
  );
});

/**
 * Authenticated procedure with full context:
 * - User must be logged in
 * - Household context available (ctx.household, ctx.householdId)
 * - Recipes and cookbooks: the Permission Policy, through the routers' access helpers
 *
 * `withIdempotency` runs first: any mutation carrying an `x-operation-id` is
 * executed at most once, and a duplicate replay returns the stored response
 * (ADR-0002). Claims are scoped by the session user id (populated on the base
 * context before auth), so a cache hit only short-circuits for the same user;
 * an expired/absent session keys differently and falls through to `withAuth`.
 * Queries and mutations without the header pass straight through.
 */
export const authedProcedure = publicProcedure
  .use(withIdempotency)
  .use(withAuth)
  .use(async ({ ctx, path, type, next }) => {
    await guardDemoProcedure(path, type, ctx.clientIp, ctx.isServerAdmin);

    return next();
  })
  // A client-made id another household's row holds, or a reference to one, answers like a missing row.
  // A write its Owner's move overtook, or a deadlock's victim, is a 503 the Outbox retries (a 409 parks).
  .use(async ({ next }) => {
    const result = await next();

    if (
      !result.ok &&
      (isPrimaryKeyCollision(result.error) ||
        result.error.cause instanceof ForeignHouseholdReferenceError)
    ) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Not found" });
    }
    if (!result.ok && result.error.cause instanceof PantryAmountTooLargeError) {
      throw new TRPCError({ code: "BAD_REQUEST", message: result.error.cause.message });
    }
    if (!result.ok && isRetryableConflict(result.error)) {
      throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Changed meanwhile, try again" });
    }

    return result;
  });

/** Signed in, nothing more: a realtime subscription reads its household itself. */
export const signedInProcedure = publicProcedure.use(({ ctx, next }) =>
  next({ ctx: { ...ctx, user: signedInUser(ctx) } })
);

export type ShareLinkProcedureContext = Context & {
  shareLink: { share: ShareLinkDto; token: string };
};

/** A reader of an active Share Link, signed in or not; any other token answers NOT_FOUND. */
export const shareLinkProcedure = publicProcedure
  .input(ResolveShareLinkInputSchema)
  .use(async ({ ctx, input, next }) => {
    const share = await getActiveShareLinkByToken(input.token, { touchLastAccessedAt: true });

    if (!share) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Share link not found" });
    }

    return next({
      ctx: { ...ctx, shareLink: { share, token: input.token } } as ShareLinkProcedureContext,
    });
  });

export type AuthedProcedureContext = Omit<Context, "household"> & {
  user: User;
  // The request's own household, or the cached one `withAuth` falls back to.
  household: NonNullable<Context["household"]> | HouseholdWithUsersNamesDto;
  householdId: string;
  isServerAdmin: boolean;
  operationId: OperationId | null;
};

/** The caller, as the repositories scope what a viewer may read and edit. */
export function viewerOf(
  ctx: Pick<AuthedProcedureContext, "householdId"> & { user: { id: string } }
): RecipeListContext {
  return { userId: ctx.user.id, householdId: ctx.householdId };
}

/** The caller as the Ingredient catalogue judges an edit: a member of their household (ADR-0042). */
export function actorOf(
  ctx: Pick<AuthedProcedureContext, "householdId" | "isServerAdmin"> & {
    user: { id: string };
  }
): CatalogueActor {
  return { ...viewerOf(ctx), isServerAdmin: ctx.isServerAdmin };
}

/**
 * Middleware that enforces server admin access.
 * Checks both authentication and admin role.
 */
const withServerAdmin = middleware(async ({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "You must be logged in to access this resource",
    });
  }

  const user = ctx.user;

  const isAdmin = await isUserServerAdmin(user.id);

  if (!isAdmin) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Server admin access required",
    });
  }

  return next({
    ctx: {
      ...ctx,
      user,
    },
  });
});

/**
 * Admin procedure that enforces server admin access:
 * - User must be logged in
 * - User must be a server admin (owner or admin role)
 */
export const adminProcedure = publicProcedure.use(withServerAdmin);

export type AdminProcedureContext = Context & {
  user: User;
};
