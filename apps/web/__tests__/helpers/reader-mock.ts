import { vi } from "vitest";

import type { ReaderPermissions } from "@norish/shared-react/reader";
import type { User } from "@norish/shared/contracts";
import type {
  DeviceKind,
  DevicePreferences,
} from "@norish/shared/contracts/zod/device-preferences";
import { DEVICE_PREFERENCE_DEFAULTS } from "@norish/shared/contracts/zod/device-preferences";

type DevicePreferenceKey = keyof DevicePreferences;

/**
 * `@norish/shared-react/reader` over the test's own state, for a `vi.mock` without a query cache:
 * `read` runs on every render and `set` hears every write.
 */
export async function mockDevicePreferences(
  read: () => Partial<DevicePreferences> = () => ({}),
  {
    kind = () => "phone",
    set = () => {},
    reader = () => ({}),
  }: {
    kind?: () => DeviceKind;
    set?: (key: DevicePreferenceKey, next: unknown) => void;
    reader?: () => MockReader;
  } = {}
) {
  const { arrangedSections, hiddenItemVisibility, sharedPageSections } = await vi.importActual<
    typeof import("@norish/shared-react/reader")
  >("@norish/shared-react/reader");

  return {
    ...(await mockReader(reader)),
    useHiddenItemVisibility: () => hiddenItemVisibility(read().hiddenItems ?? []),
    arrangedSections,
    sharedPageSections,
    useDeviceKind: kind,
    useArrangedSections: (arrangedKind: DeviceKind, { shared = false } = {}) => {
      const { sectionOrder, hiddenItems } = { ...DEVICE_PREFERENCE_DEFAULTS, ...read() };

      return shared
        ? sharedPageSections(arrangedKind, hiddenItems)
        : arrangedSections(arrangedKind, sectionOrder, hiddenItems);
    },
    useDevicePreference: <K extends DevicePreferenceKey>(key: K) =>
      [
        { ...DEVICE_PREFERENCE_DEFAULTS, ...read() }[key],
        (next: DevicePreferences[K]) => set(key, next),
      ] as const,
  };
}

export type MockReader = {
  user?: Partial<User> | null;
  /** Over the conservative defaults. */
  permissions?: Partial<ReaderPermissions>;
  /** Whether the Reader may edit and delete a recipe; `true` by default. */
  canEditRecipe?: (ownerId: string) => boolean;
  canDeleteRecipe?: (ownerId: string) => boolean;
  allergies?: string[];
};

/** The Reader's identity, permissions and allergies over the test's own state, read on every render. */
export async function mockReader(read: () => MockReader = () => ({})) {
  const {
    normalizePermissionsData,
    selectAllows,
    selectRights,
    hiddenItemVisibility,
    HIDDEN_ITEMS,
    partitionHiddenItems,
    offeredHiddenItems,
    offeredPreferenceItems,
    measurementChoices,
    shownMeasurement,
  } = await vi.importActual<typeof import("@norish/shared-react/reader")>(
    "@norish/shared-react/reader"
  );
  const permissions = (): ReaderPermissions => ({
    ...normalizePermissionsData(null),
    ...read().permissions,
  });

  return {
    normalizePermissionsData,
    selectAllows,
    selectRights,
    HIDDEN_ITEMS,
    hiddenItemVisibility,
    partitionHiddenItems,
    offeredHiddenItems,
    offeredPreferenceItems,
    measurementChoices,
    shownMeasurement,
    useHiddenItemVisibility: () => hiddenItemVisibility([]),
    useReader: () => ({
      user: read().user ?? null,
      isLoading: false,
    }),
    useHousehold: () => {
      const id = permissions().householdId;

      return {
        household: id ? { id } : null,
        currentUserId: read().user?.id,
        isAdmin: false,
        error: null,
        isLoading: false,
      };
    },
    useSignOut: () => async () => {},
    useProfileQuery: () => ({ user: read().user ?? null, apiKeys: [] }),
    usePermissions: <T>(select: (p: ReaderPermissions) => T) => select(permissions()),
    useReaderOwner: () => {
      const userId = read().user?.id;
      const householdId = permissions().householdId;

      return userId && householdId ? { userId, householdId } : null;
    },
    // Permissions with a household decide as the app does; without, every right but the share mark.
    useRights: () => ({
      isLoading: false,
      of: ({ householdId }: { householdId: string }) =>
        permissions().householdId === null
          ? {
              canUse: true,
              canEdit: read().canEditRecipe?.(householdId) ?? true,
              canDelete: read().canDeleteRecipe?.(householdId) ?? true,
              sharedFrom: null,
            }
          : selectRights(permissions(), householdId),
    }),
    useFromChoices: () => {
      const { householdId, recipeSharers } = permissions();

      return householdId && recipeSharers.length > 0
        ? [{ id: householdId, name: "Ours" }, ...recipeSharers]
        : [];
    },
    useActiveAllergies: () => {
      const allergies = read().allergies ?? [];

      return { allergies, allergySet: new Set(allergies.map((a) => a.toLowerCase())) };
    },
  };
}
