import type { ReactNode } from "react";
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import common from "@norish/i18n/messages/en/common.json";
import groceries from "@norish/i18n/messages/en/groceries.json";
import recipes from "@norish/i18n/messages/en/recipes.json";

/** Renders with the English messages, for what a piece of the Pantry says. */
export const renderInEnglish = (ui: ReactNode) =>
  render(ui, {
    wrapper: ({ children }) => (
      <NextIntlClientProvider locale="en" messages={{ common, groceries, recipes }}>
        {children}
      </NextIntlClientProvider>
    ),
  });

export const pantryEntry = (over: Partial<PantryIngredientDto> = {}): PantryIngredientDto => ({
  id: "p-egg",
  userId: "u1",
  ingredientId: "i-egg",
  name: "eggs",
  amount: null,
  unit: null,
  expiryDate: null,
  runOut: false,
  version: 1,
  ancestorIds: [],
  localeNames: {},
  ...over,
});
