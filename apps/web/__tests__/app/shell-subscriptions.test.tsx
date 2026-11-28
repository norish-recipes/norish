// @vitest-environment jsdom
/** The shell hears a shared plan's change, so an open recipe page of it goes with its entry. */
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const sharedPlan = vi.hoisted(() => vi.fn());

vi.mock("@norish/shared-react/calendar", () => ({ useSharedPlanSubscription: sharedPlan }));
vi.mock("@norish/shared-react/config", () => ({ useConfigSubscription: () => undefined }));
vi.mock("@norish/shared-react/reader", () => ({
  useHouseholdSubscription: () => undefined,
  usePermissionsSubscription: () => undefined,
  useSessionExpiry: () => undefined,
}));
vi.mock("@norish/shared-react/recipes", () => ({
  useArchiveImportOutcome: () => undefined,
  useRecipeOutcomesSubscription: () => undefined,
}));

const { ShellSubscriptions } = await import("@/app/(app)/shell-subscriptions");

describe("ShellSubscriptions", () => {
  it("hears a shared plan's change on every page, the calendar mounted or not", () => {
    renderHook(() => ShellSubscriptions());

    expect(sharedPlan).toHaveBeenCalledTimes(1);
  });
});
