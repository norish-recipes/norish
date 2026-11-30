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
const { DEMO_REFUSED_PROCEDURES, isDemoRefused } = await import("@norish/shared-server/demo-mode");
const { createCallerFactory } = await import("../../src/trpc");
const { RefusalError } = await import("../../src/refusal");

const paths = Object.keys(appRouter._def.procedures);

// Pinned here, not read from the production list, so a dropped entry fails.
const refused = [
  "caldav.checkConnection",
  "caldav.deleteConfig",
  "caldav.fetchCalendars",
  "caldav.getConfig",
  "caldav.getPassword",
  "caldav.getSummary",
  "caldav.getSyncStatus",
  "caldav.saveConfig",
  "caldav.syncAll",
  "caldav.testConnection",
  "caldav.triggerSync",
  "householdShares.accept",
  "householdShares.create",
  "householdShares.renewInvite",
  "households.join",
  "households.leave",
  "households.transferAdmin",
  "ingredients.generateIcon",
  "recipes.requestEnrichment",
  "recipes.uploadGalleryVideo",
  "siteAuthTokens.create",
  "siteAuthTokens.remove",
  "siteAuthTokens.update",
  "user.apiKeys.create",
  "user.apiKeys.delete",
  "user.apiKeys.toggle",
  "user.deleteAccount",
  "user.deleteAvatar",
  "user.updateName",
  "user.uploadAvatar",
];

type Call = (input?: unknown) => Promise<unknown>;

function procedureAt(path: string, isServerAdmin = false): Call {
  const caller = createCallerFactory(appRouter)({
    user: createMockUser({ isServerAdmin }),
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
    SERVER_CONFIG.DEMO_MODE = true;
    for (const entry of DEMO_REFUSED_PROCEDURES) {
      expect(
        paths.some((path) => isDemoRefused(path, false) && path.startsWith(entry)),
        entry
      ).toBe(true);
    }
  });

  it("cover every procedure of a refused router, and nothing outside the list", () => {
    SERVER_CONFIG.DEMO_MODE = true;
    expect(paths.filter((path) => isDemoRefused(path, false)).sort()).toEqual([...refused].sort());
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

  // A blank name is answered by the handler itself, before any repository call.
  const blankName = { name: " ", version: 1 };

  it("lets an admin reach a refused procedure's handler", async () => {
    SERVER_CONFIG.DEMO_MODE = true;
    expect(await procedureAt("user.updateName", true)(blankName)).toEqual({
      success: false,
      error: "Name cannot be empty",
    });
  });

  it("lets a member reach a refused procedure's handler without the flag", async () => {
    expect(await procedureAt("user.updateName")(blankName)).toEqual({
      success: false,
      error: "Name cannot be empty",
    });
  });
});
