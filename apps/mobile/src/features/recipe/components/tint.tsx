import React, { createContext, use } from "react";

import type { DishTint } from "../utils/dish-tint";

/** The page's Dish Colour tint, or null on the plain theme. */
export const TintContext = createContext<DishTint | null>(null);

export const useTint = () => use(TintContext);
