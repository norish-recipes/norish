/**
 * The recipe page's subscriptions name the reads they keep current, so web
 * doesn't read them again each time a component mounts one.
 */

import { afterEach, describe, expect, it, vi } from "vitest";

import { createTestQueryClient } from "@norish/shared-react/platform/testing";

import { renderHookWithClient } from "../../../__tests__/hooks/render-hook";
import { isKeptCurrent } from "../../realtime/kept-current";
import { useRecipeEnrichmentSubscription } from "../use-recipe-enrichment";
import { useRecipeSubscription } from "../use-recipe-subscription";
import { useShareLinkSubscription } from "../use-share-link-subscription";

vi.mock("../../realtime/use-realtime-subscription", () => ({
  useRealtimeSubscription: () => undefined,
}));

vi.mock("../../reader", () => ({ useReader: () => ({ user: { id: "user-1" } }) }));

const key = (path: string, input: unknown, root = "recipes") => [
  [root, path],
  { input, type: "query" },
];
const procedure = (path: string, root = "recipes") => ({
  pathKey: () => [[root, path]],
  queryKey: (input?: unknown) => key(path, input, root),
  queryOptions: (input: unknown) => ({
    queryKey: key(path, input, root),
    queryFn: () => new Promise(() => {}),
  }),
});

vi.mock("../../trpc", () => ({
  useTRPC: () => ({
    recipes: {
      get: procedure("get"),
      enrichmentStatus: procedure("enrichmentStatus"),
    },
    permissions: { get: procedure("get", "permissions") },
    shareLinks: {
      list: procedure("list", "shareLinks"),
      get: procedure("get", "shareLinks"),
      listMine: procedure("listMine", "shareLinks"),
      listAdmin: procedure("listAdmin", "shareLinks"),
    },
  }),
}));

let unmount: (() => void) | undefined;

afterEach(() => {
  unmount?.();
  unmount = undefined;
});

describe("the recipe page's subscriptions", () => {
  it("keep the recipe, its enrichment status and its shares current while mounted", () => {
    ({ unmount } = renderHookWithClient(createTestQueryClient(), () => {
      useRecipeSubscription("recipe-1");
      useShareLinkSubscription({ kind: "recipe", id: "recipe-1" });
      useRecipeEnrichmentSubscription("recipe-1");
    }));

    expect(isKeptCurrent(key("get", { id: "recipe-1" }), Date.now())).toBe(true);
    expect(isKeptCurrent(key("enrichmentStatus", { recipeId: "recipe-1" }), Date.now())).toBe(true);
    expect(
      isKeptCurrent(
        key("list", { target: { kind: "recipe", id: "recipe-1" } }, "shareLinks"),
        Date.now()
      )
    ).toBe(true);
    expect(isKeptCurrent(key("get", { id: "recipe-2" }), Date.now())).toBe(false);
  });
});
