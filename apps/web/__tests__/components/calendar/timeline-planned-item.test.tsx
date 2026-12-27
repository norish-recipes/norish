import { TimelinePlannedItem } from "@/components/calendar/timeline-planned-item";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

// The reader's household is household-1; the Smiths share their plan with it.
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: { name: string }) =>
    key === "sharedBy" ? `Shared by ${values?.name}` : key,
}));
vi.mock("@norish/shared-react/calendar", () => ({
  usePlannedItemText: () => (item: { recipeName: string | null }) => ({
    title: item.recipeName ?? "",
    subtitle: null,
  }),
  usePlanRights: () => ({
    ofEntry: (entry: { householdId: string; itemType: string; recipeId: string | null }) => {
      const canChange = entry.householdId === "household-1";

      return {
        canChange,
        sharedFrom: canChange
          ? null
          : { id: entry.householdId, name: "The Smiths", expiresAt: null },
        opens: canChange ? "entry" : entry.recipeId ? "recipe" : null,
        mark: null,
        ringed: false,
      };
    },
  }),
}));

vi.mock("@/hooks/use-recipe-prefetch", () => ({
  useRecipePrefetch: () => vi.fn(),
}));

vi.mock("@/components/calendar/planned-item-content", () => ({
  PlannedItemContent: () => <span>planned item</span>,
}));

vi.mock("@dnd-kit/core", () => ({
  useDraggable: () => ({
    setNodeRef: vi.fn(),
    attributes: {},
    listeners: {},
    isDragging: false,
  }),
}));

describe("TimelinePlannedItem", () => {
  it("allows vertical touch scrolling on planned item cards", () => {
    render(
      <TimelinePlannedItem
        item={{
          id: "item-1",
          householdId: "household-1",
          joinedHouseholdId: null,
          date: "2026-02-11",
          slot: "Lunch",
          sortOrder: 0,
          itemType: "recipe",
          recipeId: "recipe-1",
          recipeName: "Pasta",
          title: null,
          userId: "user-1",
          recipeImage: null,
          servings: null,
          recipeServings: null,
          calories: null,
          version: 1,
          createdAt: new Date(0),
          updatedAt: new Date(0),
        }}
      />
    );

    const draggable = screen.getByText("planned item").closest("div");

    expect(draggable).toHaveClass("touch-pan-y");
    expect(draggable).not.toHaveClass("touch-none");
  });

  const shared = {
    id: "entry-1",
    householdId: "smiths",
    joinedHouseholdId: null,
    date: "2026-02-11",
    slot: "Lunch" as const,
    sortOrder: 0,
    itemType: "recipe" as const,
    recipeId: "recipe-1",
    recipeName: "Stew",
    title: null,
    userId: null,
    recipeImage: null,
    servings: null,
    recipeServings: null,
    calories: null,
    version: 1,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };

  it("opens a shared plan's recipe read-only, with its entry for Add to plan, never its panel", () => {
    const onRecipeClick = vi.fn();

    render(<TimelinePlannedItem item={shared} onRecipeClick={onRecipeClick} />);
    fireEvent.click(screen.getByRole("button"));

    expect(push).toHaveBeenCalledWith("/recipes/recipe-1?entry=entry-1");
    expect(onRecipeClick).not.toHaveBeenCalled();
  });

  it("names a shared plan's entry with its household, and opens it from the keyboard", () => {
    render(<TimelinePlannedItem item={shared} />);
    const opener = screen.getByRole("button", { name: "Stew, Shared by The Smiths" });

    opener.focus();
    expect(opener).toHaveFocus();
    fireEvent.click(opener);
    expect(push).toHaveBeenCalledWith("/recipes/recipe-1?entry=entry-1");
  });

  it("offers nothing on a shared plan's note", () => {
    render(
      <TimelinePlannedItem
        item={{ ...shared, itemType: "note", recipeId: null, title: "Leftovers" }}
        onNoteClick={vi.fn()}
      />
    );

    expect(screen.queryByRole("button")).toBeNull();
  });
});
