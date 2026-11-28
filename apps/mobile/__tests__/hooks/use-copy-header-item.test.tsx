// @vitest-environment jsdom
import { useCopyHeaderItem } from "@/hooks/use-copy-header-item";
import { cookbookRoute, recipeRoute } from "@/lib/tab-routes";
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({ copy: {} as Record<string, unknown>, push: vi.fn() }));

vi.mock("expo-router", () => ({ useRouter: () => ({ push: held.push }) }));
vi.mock("@/lib/i18n/use-text", () => ({ useText: () => (id: string) => id }));
vi.mock("@norish/shared-react/calendar", () => ({ showOwnPlan: vi.fn() }));
vi.mock("@norish/shared-react/recipes", () => ({ useSharedCopy: () => held.copy }));

const original = (kind: "recipe" | "cookbook", label: string) => ({
  available: true,
  kind,
  label,
  saved: { kind, id: "original-1", original: true },
  isPending: false,
  press: (go: (saved: unknown) => void) => go({ kind, id: "original-1", original: true }),
});

describe("useCopyHeaderItem", () => {
  beforeEach(() => held.push.mockClear());

  it("reads Open recipe on a link whose original the reader may use, and opens the original", () => {
    held.copy = original("recipe", "openRecipe");
    const [item] = renderHook(() => useCopyHeaderItem({ token: "abc" })).result.current;

    expect(item).toMatchObject({ label: "recipes.savedCopy.openRecipe" });
    (item as { onPress: () => void }).onPress();
    expect(held.push).toHaveBeenCalledWith(recipeRoute("original-1"));
  });

  it("reads Open cookbook on a cookbook's link, and opens the cookbook", () => {
    held.copy = original("cookbook", "openCookbook");
    const [item] = renderHook(() => useCopyHeaderItem({ token: "abc" })).result.current;

    expect(item).toMatchObject({ label: "recipes.savedCopy.openCookbook" });
    (item as { onPress: () => void }).onPress();
    expect(held.push).toHaveBeenCalledWith(cookbookRoute("original-1"));
  });

  it("shows the plan's icon on Add to plan and Open plan, apart from an Open copy's", () => {
    const icon = (copy: Record<string, unknown>) => {
      held.copy = copy;

      return renderHook(() => useCopyHeaderItem({ token: "abc" })).result.current[0];
    };
    const plan = { available: true, kind: "plannedRecipe", isPending: false, press: vi.fn() };

    expect(icon({ ...plan, label: "addToPlan", saved: null })).toMatchObject({
      icon: { name: "calendar" },
    });
    expect(icon({ ...plan, label: "openPlan", saved: { kind: "plannedRecipe" } })).toMatchObject({
      icon: { name: "calendar" },
    });
    expect(icon(original("recipe", "openCopy"))).toMatchObject({
      icon: { name: "arrow.up.right.square" },
    });
  });

  it("offers nothing to the sharing household", () => {
    held.copy = { available: false };

    expect(renderHook(() => useCopyHeaderItem({ token: "abc" })).result.current).toEqual([]);
  });
});
