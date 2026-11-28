import type { ReactNode } from "react";
import React, { createContext, use } from "react";
import { View } from "react-native";
import { ServerImage } from "@/components/server-image";

import { useIngredientIconAddress, useListHasIcon } from "@norish/shared-react/ingredients";
import { useHiddenItemVisibility } from "@norish/shared-react/reader";

/** Whether another food of the list has an icon, so a food without one keeps an empty slot. */
const IconSlotContext = createContext(false);

/** Wraps a list of rows: each row's `foodId` is its food's Ingredient id, whose icon (or the `icon`
 * address the row already has) says whether the list has slots; `always` keeps them, for a list
 * whose rows change under a search. */
export function IngredientIconSlots({
  rows,
  always = false,
  children,
}: {
  rows: readonly { foodId?: string | null; icon?: string | null }[];
  always?: boolean;
  children: ReactNode;
}) {
  const hasIcon = useListHasIcon(rows.map((row) => row.foodId));
  const given = rows.some((row) => Boolean(row.icon));

  return <IconSlotContext value={always || hasIcon || given}>{children}</IconSlotContext>;
}

/** A food's icon, or the `icon` address its row already has; where it has none, an empty slot of
 * its size if its list has icons, else nothing. */
export function IngredientIcon({
  ingredientId,
  icon,
  size = 28,
}: {
  ingredientId: string | null | undefined;
  icon?: string | null;
  size?: number;
}) {
  const { showIngredientIcons } = useHiddenItemVisibility();

  if (!showIngredientIcons) return null;

  return <Icon icon={icon} ingredientId={ingredientId ?? ""} size={size} />;
}

function Icon({
  ingredientId,
  icon,
  size,
}: {
  ingredientId: string;
  icon: string | null | undefined;
  size: number;
}) {
  const read = useIngredientIconAddress(ingredientId);
  const address = icon === undefined ? read : icon;
  const slot = use(IconSlotContext);

  if (!address && !slot) return null;

  // The slot is a view of its own that never collapses: a picture arriving or leaving beside its
  // siblings otherwise unmounts out of order and Fabric asserts on the child index.
  return (
    <View collapsable={false} style={{ width: size, height: size }}>
      {address ? (
        <ServerImage
          accessibilityElementsHidden
          contentFit="contain"
          path={address}
          style={{ width: size, height: size }}
        />
      ) : null}
    </View>
  );
}
