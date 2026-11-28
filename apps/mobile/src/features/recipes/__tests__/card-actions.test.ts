import {
  cookbookMenuActions,
  cookbookPageActions,
  recipeMenuActions,
  recipeSwipeActions,
} from "@/features/recipes/utils/card-actions";
import { describe, expect, it } from "vitest";

describe("recipeSwipeActions", () => {
  it("offers Delete only to a reader who may delete", () => {
    expect(recipeSwipeActions({ canUse: true, canDelete: true })).toEqual([
      "groceries",
      "plan",
      "delete",
    ]);
    expect(recipeSwipeActions({ canUse: true, canDelete: false })).toEqual(["groceries", "plan"]);
  });

  it("never plans a recipe only shared with the household", () => {
    expect(recipeSwipeActions({ canUse: false, canDelete: false })).toEqual(["groceries"]);
  });
});

describe("recipeMenuActions", () => {
  it("lists the board's menu with Delete last", () => {
    expect(
      recipeMenuActions({ canUse: true, canDelete: true, canRemoveFromCookbook: false })
    ).toEqual(["favourite", "groceries", "plan", "addToCookbook", "delete"]);
  });

  it("puts Remove from cookbook before Delete inside a cookbook", () => {
    expect(
      recipeMenuActions({ canUse: true, canDelete: true, canRemoveFromCookbook: true })
    ).toEqual(["favourite", "groceries", "plan", "addToCookbook", "removeFromCookbook", "delete"]);
  });

  it("offers only groceries on a recipe only shared with the household", () => {
    expect(
      recipeMenuActions({ canUse: false, canDelete: false, canRemoveFromCookbook: false })
    ).toEqual(["groceries"]);
  });

  it("drops what the reader may not do", () => {
    expect(
      recipeMenuActions({ canUse: true, canDelete: false, canRemoveFromCookbook: false })
    ).toEqual(["favourite", "groceries", "plan", "addToCookbook"]);
  });
});

describe("cookbookMenuActions", () => {
  it("splits editing from deleting", () => {
    expect(cookbookMenuActions({ canEdit: true, canDelete: true })).toEqual([
      "addRecipes",
      "rename",
      "delete",
    ]);
    expect(cookbookMenuActions({ canEdit: true, canDelete: false })).toEqual([
      "addRecipes",
      "rename",
    ]);
    expect(cookbookMenuActions({ canEdit: false, canDelete: true })).toEqual(["delete"]);
    expect(cookbookMenuActions({ canEdit: false, canDelete: false })).toEqual([]);
  });
});

describe("cookbookPageActions", () => {
  it("lists the board's menu with Delete cookbook last", () => {
    expect(cookbookPageActions({ canEdit: true, canDelete: true })).toEqual([
      "addRecipes",
      "rename",
      "changeCover",
      "share",
      "delete",
    ]);
  });

  it("offers filing, renaming, the cover and sharing only to a reader who may edit", () => {
    expect(cookbookPageActions({ canEdit: false, canDelete: true })).toEqual(["delete"]);
  });

  it("offers Delete only to a reader who may delete", () => {
    expect(cookbookPageActions({ canEdit: true, canDelete: false })).toEqual([
      "addRecipes",
      "rename",
      "changeCover",
      "share",
    ]);
  });

  it("has no menu for a reader who may do neither", () => {
    expect(cookbookPageActions({ canEdit: false, canDelete: false })).toEqual([]);
  });
});
