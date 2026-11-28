/** The shared-plan word is heard app-wide, so an open plan-only recipe goes with its entry. */
import { renderHook, waitFor } from "@testing-library/react";
import { TRPCClientError } from "@trpc/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTestWrapper } from "@norish/shared-react/platform/testing";

import { emitTrackedEventOn } from "../../../__tests__/realtime/tracked-event";
import { createOfflineQueryClient } from "../../offline/cache-manager";
import { useRecipeQuery } from "../../recipes/use-recipe-query";
import { keyOf, resetTRPCFake, serveTRPC } from "../../trpc/testing";
import { useCalendarSubscription, useSharedPlanSubscription } from "../use-calendar-subscription";

const useSubscriptionMock = vi.hoisted(() => vi.fn());

vi.mock("@trpc/tanstack-react-query", async () => ({
  ...(await vi.importActual<object>("@trpc/tanstack-react-query")),
  useSubscription: useSubscriptionMock,
}));
vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

const notFound = TRPCClientError.from({
  error: { message: "NOT_FOUND", code: -32004, data: { code: "NOT_FOUND", httpStatus: 404 } },
});
const subscribed = () =>
  useSubscriptionMock.mock.calls.map(([options]) => (options as { path: string }).path);

describe("the shared-plan word", () => {
  beforeEach(() => {
    resetTRPCFake();
    useSubscriptionMock.mockReset();
  });

  it("is left to the app-wide subscription by the calendar's", () => {
    renderHook(() => useCalendarSubscription(), {
      wrapper: createTestWrapper(createOfflineQueryClient()),
    });

    expect(subscribed()).not.toContain("calendar.onSharedPlanChanged");
  });

  it("takes an open plan-only recipe away when its entry went, with no calendar mounted", async () => {
    const queryClient = createOfflineQueryClient();

    queryClient.setQueryData(keyOf("permissions.get"), {
      householdId: "ours",
      planSharers: [{ id: "smiths", name: "The Smiths", expiresAt: null }],
    });
    queryClient.setQueryData(keyOf("recipes.get", { id: "stew" }), {
      id: "stew",
      householdId: "smiths",
    });
    const { result } = renderHook(
      () => {
        useSharedPlanSubscription();

        return useRecipeQuery("stew");
      },
      { wrapper: createTestWrapper(queryClient) }
    );

    expect(result.current.state).toBe("ready");
    expect(subscribed().filter((path) => path === "calendar.onSharedPlanChanged")).toHaveLength(1);

    serveTRPC((path) =>
      path === "recipes.get" ? Promise.reject(notFound) : new Promise(() => undefined)
    );
    emitTrackedEventOn(useSubscriptionMock, "calendar.onSharedPlanChanged", {
      householdId: "smiths",
    });

    // The offline client tries a failed read once more, a second later.
    await waitFor(() => expect(result.current.state).toBe("not-found"), { timeout: 3000 });
  });
});
