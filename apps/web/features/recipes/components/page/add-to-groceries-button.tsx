"use client";

import React, { useState } from "react";
import MiniGroceries from "@/components/Panel/consumers/mini-groceries";
import { AddToGroceriesTextButton } from "@/features/recipes/components/read-only/section-frame";

import { useLoadedPageRecipe, usePageServings } from "@norish/shared-react/recipes";

type Props = {
  recipeId: string;
};
export default function AddToGroceries({ recipeId }: Props) {
  const [open, setOpen] = useState(false);
  const recipe = useLoadedPageRecipe();
  const currentServings = usePageServings();
  return (
    <>
      <AddToGroceriesTextButton onPress={() => setOpen(true)} />
      <MiniGroceries
        initialServings={currentServings}
        open={open}
        originalServings={recipe.servings}
        recipeId={recipeId}
        onOpenChange={setOpen}
      />
    </>
  );
}
