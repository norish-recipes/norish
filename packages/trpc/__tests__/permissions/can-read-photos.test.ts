// @vitest-environment node
import { expect, it, vi } from "vitest";

import { permissionsProcedures } from "../../src/routers/permissions/permissions";
import { createMockAuthedContext, createMockCallerContext } from "../calendar/test-utils";

const isAIEnabled = vi.hoisted(() => vi.fn());

vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getRecipePermissionPolicy: async () => ({}),
  isAIEnabled,
  isImageGenerationConfigured: async () => false,
}));
vi.mock("@norish/db", () => ({ isUserServerAdmin: async () => false }));
vi.mock("@norish/db/repositories/household-shares", () => ({
  getHouseholdsSharingWith: async () => [],
}));
vi.mock("@norish/db/repositories/recipes", () => ({ recipeSharers: async () => [] }));

it.each([true, false])("answers canReadPhotos with AI on: %s", async (enabled) => {
  isAIEnabled.mockResolvedValue(enabled);
  const caller = permissionsProcedures.createCaller(
    createMockCallerContext(createMockAuthedContext())
  );

  await expect(caller.get()).resolves.toMatchObject({ canReadPhotos: enabled });
});
