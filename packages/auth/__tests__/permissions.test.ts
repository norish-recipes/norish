import { beforeEach, describe, expect, it, vi } from "vitest";

import { canAccessResource, resourceAccessOf } from "@norish/auth/permissions";
import { recipeSharers } from "@norish/db/repositories/recipes";

const stored = vi.hoisted(() => ({
  policy: {} as Record<string, string>,
  sharers: [] as Array<{ id: string; name: string; expiresAt: Date | null }>,
}));

vi.mock("@norish/db/repositories/server-config", () => ({
  getRecipePermissionPolicy: vi.fn(async () => stored.policy),
}));
vi.mock("@norish/db/repositories/recipes", async () => {
  const recipeSharers = vi.fn(async () => stored.sharers);

  return {
    recipeSharers,
    withSharers: async (ctx: { householdId: string }) => ({
      ...ctx,
      sharers: (await recipeSharers()).map((sharer) => sharer.id),
    }),
  };
});

describe("canAccessResource", () => {
  beforeEach(() => {
    stored.policy = { view: "everyone", edit: "household", delete: "household" };
    stored.sharers = [];
  });

  it.each(["view", "edit", "delete"] as const)(
    "lets the row's own household %s it under any policy",
    async (action) => {
      stored.policy = { view: "household", edit: "household", delete: "household" };
      expect(await canAccessResource(action, "household1", "household1")).toBe(true);
    }
  );

  it("lets another household do what the policy opens to everyone, and nothing else", async () => {
    expect(await canAccessResource("view", "household3", "household1")).toBe(true);
    expect(await canAccessResource("edit", "household3", "household1")).toBe(false);
    expect(await canAccessResource("delete", "household3", "household1")).toBe(false);
  });

  it("hides another household's row under view Household", async () => {
    stored.policy = { view: "household", edit: "household", delete: "household" };
    expect(await canAccessResource("view", "household3", "household1")).toBe(false);
  });

  it("lets a household with a live recipe share view the row, and only view", async () => {
    stored.policy = { view: "household", edit: "household", delete: "household" };
    stored.sharers = [{ id: "household1", name: "The Smiths", expiresAt: null }];

    expect(await canAccessResource("view", "household3", "household1")).toBe(true);
    expect(await canAccessResource("use", "household3", "household1")).toBe(false);
    expect(await canAccessResource("edit", "household3", "household1")).toBe(false);
    expect(await canAccessResource("delete", "household3", "household1")).toBe(false);
  });
});

describe("resourceAccessOf", () => {
  it("reads the reader's shares once for every household asked about", async () => {
    stored.policy = { view: "household", edit: "household", delete: "household" };
    stored.sharers = [{ id: "household1", name: "The Smiths", expiresAt: null }];
    vi.mocked(recipeSharers).mockClear();

    const access = await resourceAccessOf("edit", "household3", [
      "household1",
      "household2",
      "household3",
      "household1",
    ]);

    expect(access).toEqual(
      new Map([
        ["household1", false],
        ["household2", undefined],
        ["household3", true],
      ])
    );
    expect(recipeSharers).toHaveBeenCalledTimes(1);
  });
});
