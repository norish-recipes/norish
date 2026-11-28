import { useRecipePermissions } from "@norish/shared-react/reader";

type HouseholdRow = { householdId: string };

/** Whether the Reader may edit or delete a recipe or cookbook of a household, and the household
 * it is only shared from; cookbooks answer to the recipe policy. */
export function useHouseholdRights() {
  const { canEditRecipe, canDeleteRecipe, sharedFrom } = useRecipePermissions();

  return {
    canEdit: (row: HouseholdRow) => canEditRecipe(row.householdId),
    canDelete: (row: HouseholdRow) => canDeleteRecipe(row.householdId),
    sharedFrom: (row: HouseholdRow) => sharedFrom(row.householdId),
  };
}
