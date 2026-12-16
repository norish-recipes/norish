import type { Ionicons } from "@/components/icon";
import type { GroceriesSection } from "@/lib/groceries-section";
import type { Href } from "expo-router";
import type { ComponentProps } from "react";
import { cookModeRoute, TAB_ROUTES } from "@/lib/tab-routes";

import type { LibraryTypeFilter } from "@norish/shared/contracts";

/** A page's action (Cook, Add recipe, Add items, Plan recipe): its icon, label, test id and route.
 * The accessory holds it on an iPhone; beside a side bar the page draws it. */
export type PageAction = {
  icon: ComponentProps<typeof Ionicons>["name"];
  labelId: string;
  testID: string;
  route: Href;
};

const ADD_RECIPE: PageAction = {
  icon: "add-circle-outline",
  labelId: "recipes.dashboard.addRecipe",
  testID: "add-recipe",
  route: "/add-recipe",
};

const ADD_COOKBOOK: PageAction = {
  icon: "add-circle-outline",
  labelId: "recipes.cookbooks.addCookbook",
  testID: "add-cookbook",
  route: TAB_ROUTES.recipes.newCookbook,
};

const ADD_GROCERY: PageAction = {
  icon: "add-circle-outline",
  labelId: "groceries.page.addItems",
  testID: "add-grocery",
  route: TAB_ROUTES.groceries.add,
};

const ADD_TO_PANTRY: PageAction = {
  icon: "add-circle-outline",
  labelId: "groceries.page.addItems",
  testID: "add-pantry",
  route: TAB_ROUTES.groceries.pantryAdd,
};

/** The Calendar's, on a plan that takes an entry. */
export const PLAN_RECIPE: PageAction = {
  icon: "calendar-outline",
  labelId: "calendar.mobile.planRecipe",
  testID: "plan-recipe-accessory",
  route: TAB_ROUTES.calendar.planRecipe,
};

/** The Library's: a cookbook on the Cookbooks lens, else a recipe. */
export const libraryAction = (lens: LibraryTypeFilter) =>
  lens === "cookbooks" ? ADD_COOKBOOK : ADD_RECIPE;

/** The Groceries page's, for the section it shows. */
export const groceriesAction = (section: GroceriesSection) =>
  section === "pantry" ? ADD_TO_PANTRY : ADD_GROCERY;

/** A cookbook page's, for a Reader who may edit it. */
export const addRecipesAction = (cookbookId: string): PageAction => ({
  icon: "add-circle-outline",
  labelId: "recipes.cookbooks.addRecipes",
  testID: "cookbook-add-recipes-accessory",
  route: { pathname: TAB_ROUTES.recipes.cookbookAddRecipes, params: { cookbookId } },
});

/** A recipe page's: none while its recipe is loading or missing. */
export const recipeAction = (recipe: { id: string } | null): PageAction | null =>
  recipe && {
    icon: "play-circle-outline",
    labelId: "recipes.detail.cook",
    testID: "cook-recipe",
    route: cookModeRoute(recipe.id),
  };
