import type { ReactNode } from "react";
import React, { createContext, use } from "react";
import { View } from "react-native";
import { ServerImage } from "@/components/server-image";

import { useIngredientIconAddress, useListHasIcon } from "@norish/shared-react/ingredients";
import { useHiddenItemVisibility } from "@norish/shared-react/reader";

/** Whether another food of the list has an icon, so a food without one keeps an empty slot. */
const IconSlotContext = createContext(false);

/** Wraps a list of rows whose food icons (or a row's own `icon`) say whether it has slots; `always`
 * keeps them, for a list whose rows change under a search. */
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
 * its size if its list has icons, else nothing. `className` styles the icon's own view. */
export function IngredientIcon({
  ingredientId,
  icon,
  size = 28,
  className,
}: {
  ingredientId: string | null | undefined;
  icon?: string | null;
  size?: number;
  className?: string;
}) {
  const { showIngredientIcons } = useHiddenItemVisibility();

  if (!showIngredientIcons) return null;

  return <Icon className={className} icon={icon} ingredientId={ingredientId ?? ""} size={size} />;
}

function Icon({
  ingredientId,
  icon,
  size,
  className,
}: {
  ingredientId: string;
  icon: string | null | undefined;
  size: number;
  className?: string;
}) {
  const read = useIngredientIconAddress(ingredientId);
  const address = icon === undefined ? read : icon;
  const slot = use(IconSlotContext);

  if (!address && !slot) return null;

  // The slot is a view of its own that never collapses: a picture arriving or leaving beside its
  // siblings otherwise unmounts out of order and Fabric asserts on the child index.
  return (
    <View className={className} collapsable={false} style={{ width: size, height: size }}>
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

/** Food icons overlapping in a row; nothing when none of them has one, so no gap is left. */
export function IngredientIconStack({
  items,
  size,
}: {
  items: { ingredientOrder: number; foodId: string | null; icon: string | null | undefined }[];
  size: number;
}) {
  const { showIngredientIcons } = useHiddenItemVisibility();
  const hasIcon = useListHasIcon(items.map((item) => item.foodId));

  if (!showIngredientIcons || !(hasIcon || items.some((item) => Boolean(item.icon)))) return null;

  // No slots inside: a food without an icon leaves no hole in the stack.
  return (
    <IngredientIconSlots rows={[]}>
      <View className="flex-row pl-1.5">
        {items.map((item) => (
          <IngredientIcon
            key={item.ingredientOrder}
            className="bg-surface border-surface -ml-1.5 rounded-full border-2"
            icon={item.icon}
            ingredientId={item.foodId}
            size={size}
          />
        ))}
      </View>
    </IngredientIconSlots>
  );
}
