/** A planned recipe's panel: a link to the recipe, or its title alone when it is out of view. */
import type { ReactNode } from "react";
import { EditPlannedRecipePanel } from "@/features/calendar/components/panels/edit-planned-recipe-panel";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PlannedItemFromQuery } from "@norish/shared/contracts";

const held = vi.hoisted(() => ({
  planRecipe: vi.fn(),
  saveItem: vi.fn(),
  deleteItem: vi.fn(),
  mayUse: true,
}));

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
// The draft is the real one; only the writes it hands to are held.
vi.mock("@norish/shared-react/calendar", async (importOriginal) => ({
  usePlannedItemDraft: (await importOriginal<typeof import("@norish/shared-react/calendar")>())
    .usePlannedItemDraft,
  useCalendarMutations: () => held,
}));
vi.mock("@norish/shared-react/recipes", () => ({ useMayUseRecipe: () => held.mayUse }));
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("@/components/Panel/Panel", () => {
  const Panel = ({ children }: { children: ReactNode }) => <div>{children}</div>;

  Panel.Body = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  Panel.Footer = ({ children }: { children: ReactNode }) => <div>{children}</div>;

  return { Panel, PanelPortal: ({ children }: { children: ReactNode }) => <>{children}</> };
});
vi.mock("@/components/shared/action-button", () => ({
  ActionButton: ({ children, onPress }: { children: ReactNode; onPress: () => void }) => (
    <button type="button" onClick={onPress}>
      {children}
    </button>
  ),
  IconActionButton: ({ label, onPress }: { label: string; onPress: () => void }) => (
    <button aria-label={label} type="button" onClick={onPress} />
  ),
  ActionButtonGroup: ({ children, start }: { children: ReactNode; start: ReactNode }) => (
    <div>
      {start}
      {children}
    </div>
  ),
}));

const props = { open: true, onOpenChange: vi.fn(), onShare: vi.fn(), onGroceries: vi.fn() };
const item = (recipeId: string | null) =>
  ({
    id: "item-1",
    itemType: "recipe",
    recipeId,
    recipeName: "Stew",
    recipeImage: "/recipes/r1/a.jpg",
    date: "2026-11-12",
    slot: "Dinner",
    // A recipe out of view hides the meal's servings with its own.
    servings: recipeId && 4,
    recipeServings: recipeId && 4,
  }) as PlannedItemFromQuery;

describe("EditPlannedRecipePanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    held.mayUse = true;
  });

  it("offers no share or duplicate once its recipe is only viewed, and still moves and deletes", () => {
    held.mayUse = false;
    render(<EditPlannedRecipePanel {...props} item={item("r1")} />);

    expect(screen.getByRole("link").getAttribute("href")).toBe("/recipes/r1");
    expect(screen.queryByRole("button", { name: "share" })).toBeNull();
    expect(screen.queryByText("duplicate")).toBeNull();
    expect(screen.getByText("save")).toBeTruthy();
    expect(screen.getByText("delete")).toBeTruthy();
  });

  it("links to a recipe the household may view, and plans it again", () => {
    render(<EditPlannedRecipePanel {...props} item={item("r1")} />);

    expect(screen.getByRole("link").getAttribute("href")).toBe("/recipes/r1");
    fireEvent.click(screen.getByText("duplicate"));
    expect(held.planRecipe).toHaveBeenCalledWith("2026-11-12", "Dinner", "r1", 4);
  });

  it("saves changed servings in one write, and duplicates at them", () => {
    render(<EditPlannedRecipePanel {...props} item={item("r1")} />);

    fireEvent.click(screen.getByRole("button", { name: "increaseServings" }));
    fireEvent.click(screen.getByText("duplicate"));
    expect(held.planRecipe).toHaveBeenCalledWith("2026-11-12", "Dinner", "r1", 5);
    fireEvent.click(screen.getByText("save"));
    expect(held.saveItem).toHaveBeenCalledWith("item-1", { servings: 5 });
  });

  it("opens the meal's groceries, and links to the recipe at its own servings", () => {
    render(<EditPlannedRecipePanel {...props} item={{ ...item("r1"), servings: 6 }} />);

    expect(screen.getByRole("link").getAttribute("href")).toBe("/recipes/r1?servings=6");
    fireEvent.click(screen.getByRole("button", { name: "addToGroceries" }));
    expect(held.saveItem).not.toHaveBeenCalled();
    expect(props.onGroceries).toHaveBeenCalledExactlyOnceWith(6);
  });

  it("saves the changed servings as Save does before opening the groceries at them", () => {
    render(<EditPlannedRecipePanel {...props} item={item("r1")} />);

    fireEvent.click(screen.getByRole("button", { name: "increaseServings" }));
    fireEvent.click(screen.getByRole("button", { name: "increaseServings" }));
    fireEvent.click(screen.getByRole("button", { name: "addToGroceries" }));

    expect(held.saveItem).toHaveBeenCalledExactlyOnceWith("item-1", { servings: 6 });
    expect(props.onGroceries).toHaveBeenCalledExactlyOnceWith(6);
  });

  it("offers Share, icon-only, for a recipe the household may view", () => {
    render(<EditPlannedRecipePanel {...props} item={item("r1")} />);

    fireEvent.click(screen.getByRole("button", { name: "share" }));
    expect(props.onShare).toHaveBeenCalled();
  });

  it("shows a recipe out of view by its title alone, with nothing to open or plan again", () => {
    render(<EditPlannedRecipePanel {...props} item={item(null)} />);

    expect(screen.getByTestId("planned-recipe-title-only").textContent).toContain("Stew");
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByText("duplicate")).toBeNull();
    expect(screen.queryByRole("button", { name: "share" })).toBeNull();
    // Its servings are not known here, so none are shown to change.
    expect(screen.queryByRole("button", { name: "increaseServings" })).toBeNull();
    expect(screen.getByText("delete")).toBeTruthy();
  });
});
