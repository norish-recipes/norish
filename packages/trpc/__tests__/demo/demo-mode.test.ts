// @vitest-environment node
/** Every procedure a Demo Instance refuses, through the real app router: refused for a member under
 * `DEMO_MODE`, let through for an admin and without the flag. */
import { TRPCError } from "@trpc/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { DEMO_REFUSAL } from "@norish/shared/contracts/demo";

import { createMockHousehold, createMockUser } from "../recipes/test-utils";

vi.mock("@norish/shared-server/cache/household", () => ({
  getCachedHouseholdForUser: vi.fn().mockResolvedValue(null),
}));

const { appRouter } = await import("../../src/router");
const { assertAllowedInDemo, DEMO_REFUSED, isDemoRefused } = await import("../../src/demo-mode");
const { createCallerFactory } = await import("../../src/trpc");
const { RefusalError } = await import("../../src/refusal");

const paths = Object.keys(appRouter._def.procedures);
const refused = paths.filter(isDemoRefused);

type Call = (input?: unknown) => Promise<unknown>;

function procedureAt(path: string): Call {
  const caller = createCallerFactory(appRouter)({
    user: createMockUser(),
    household: createMockHousehold(),
    connectionId: null,
    operationId: null,
    writeHousehold: null,
  });

  return path
    .split(".")
    .reduce<unknown>((node, key) => Reflect.get(node as object, key), caller) as Call;
}

afterEach(() => {
  SERVER_CONFIG.DEMO_MODE = false;
});

describe("a Demo Instance's refusals", () => {
  it("name procedures that exist", () => {
    for (const entry of DEMO_REFUSED) {
      expect(
        paths.some((path) => isDemoRefused(path) && path.startsWith(entry)),
        entry
      ).toBe(true);
    }
  });

  it("cover every procedure of a refused router, and nothing outside the list", () => {
    expect(refused).toEqual(
      expect.arrayContaining(["user.apiKeys.create", "caldav.getConfig", "caldav.syncAll"])
    );
    expect(refused).not.toContain("siteAuthTokens.list");
    expect(refused).not.toContain("recipes.deleteGalleryVideo");
    expect(refused).not.toContain("recipes.enrichmentStatus");
    expect(refused).not.toContain("ingredients.uploadIcon");
    expect(refused).not.toContain("households.join");
    expect(refused).not.toContain("user.signInMethods");
    expect(refused).not.toContain("recipes.importFromUrl");
    expect(refused).not.toContain("caldavSubscriptions.onSyncEvent");
  });

  it.each(refused)("refuses %s to a member, before reading its input", async (path) => {
    SERVER_CONFIG.DEMO_MODE = true;

    const error = await procedureAt(path)().catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(TRPCError);
    expect((error as TRPCError).code).toBe("FORBIDDEN");
    expect((error as TRPCError).cause).toBeInstanceOf(RefusalError);
    expect(((error as TRPCError).cause as InstanceType<typeof RefusalError>).refusal).toBe(
      DEMO_REFUSAL
    );
  });

  it.each(refused)("lets %s through for an admin, and without the flag", (path) => {
    SERVER_CONFIG.DEMO_MODE = true;
    expect(() => assertAllowedInDemo(path, true)).not.toThrow();
    SERVER_CONFIG.DEMO_MODE = false;
    expect(() => assertAllowedInDemo(path, false)).not.toThrow();
  });
});
