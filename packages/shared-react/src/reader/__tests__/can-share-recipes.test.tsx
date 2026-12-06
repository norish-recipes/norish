/** The recipes switch of a new share shows only once the policy is known not to be Everyone. */
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";

import { keyOf, resetTRPCFake } from "../../trpc/testing";
import { useNewShareWhat, useRecipeSharing } from "../use-household-shares";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

const render = (permissions?: object) => {
  const queryClient = createTestQueryClient();

  if (permissions) queryClient.setQueryData(keyOf("permissions.get"), permissions);

  return renderHook(() => ({ sharing: useRecipeSharing(), what: useNewShareWhat()[0] }), {
    wrapper: createTestWrapper(queryClient),
  }).result;
};
const policy = (view: string) => ({
  householdId: "ours",
  recipePolicy: { view, edit: "household", delete: "household" },
});

describe("useRecipeSharing", () => {
  beforeEach(() => resetTRPCFake());

  it("says no while the policy is not read, and does not claim Everyone", () => {
    expect(render().current.sharing).toEqual({ canShare: false, everyoneSees: false });
    expect(render().current.what.recipes).toBe(false);
  });

  it("says yes under the Household policy, no under Everyone", async () => {
    const household = render(policy("household"));

    await waitFor(() => expect(household.current.sharing.canShare).toBe(true));
    expect(household.current.what.recipes).toBe(true);
    expect(render(policy("everyone")).current.sharing).toEqual({
      canShare: false,
      everyoneSees: true,
    });
  });
});
