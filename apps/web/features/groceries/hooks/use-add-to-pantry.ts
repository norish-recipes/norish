"use client";

import { useGroceriesUiStore, usePantryQuery } from "@norish/shared-react/groceries";

/** Opens Add to pantry, from the header's button and the phone's pill. Inert until the Pantry is
 * read: a food added then could double one already kept. */
export function useAddToPantry() {
  const { isRead } = usePantryQuery();
  const isOpen = useGroceriesUiStore((state) => state.addPantryPanelOpen);
  const setOpen = useGroceriesUiStore((state) => state.setAddPantryPanelOpen);

  return { isOpen, isDisabled: !isRead, setOpen };
}
