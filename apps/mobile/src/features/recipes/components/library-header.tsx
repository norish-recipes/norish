import type { HeaderItem } from "@/lib/header-item";
import React, { useState } from "react";
import { Text, View } from "react-native";
import { FiltersButton } from "@/components/filters-button";
import { Ionicons } from "@/components/icon";
import { RollingText } from "@/components/rolling-text";
import { Segmented } from "@/components/segmented";
import { lightImpact } from "@/lib/haptics";
import { useWindowLayout } from "@/lib/window-layout";
import { useRouter } from "expo-router";
import { useIntl } from "react-intl";

import type { LibraryTypeFilter } from "@norish/shared/contracts";
import type { RecipeViewMode } from "@norish/shared/contracts/zod/device-preferences";
import { useDevicePreference } from "@norish/shared-react/reader";
import { useAppliedLibraryFilters, useLibraryFilters } from "@norish/shared-react/recipes";
import { LIBRARY_TYPE_FILTERS } from "@norish/shared/contracts";
import { hasAppliedRecipeFilters } from "@norish/shared/contracts/filter-contract";

const HEADING_KEYS = {
  all: "recipes.dashboard.libraryTitle",
  recipes: "recipes.dashboard.recipesTitle",
  cookbooks: "recipes.dashboard.cookbooksTitle",
} as const satisfies Record<LibraryTypeFilter, string>;

const VIEWS = [
  { mode: "grid", icon: "grid-outline", label: "recipes.dashboard.viewMode.grid" },
  { mode: "list", icon: "list-outline", label: "recipes.dashboard.viewMode.list" },
] as const satisfies readonly { mode: RecipeViewMode; icon: string; label: string }[];

/** The grid or list switch, the reader's own choice on this device. */
export function ViewToggle() {
  const intl = useIntl();
  const [view, setView] = useDevicePreference("recipeViewMode");

  return (
    <Segmented
      iconOnly
      segments={VIEWS.map(({ mode, icon, label }) => ({
        value: mode,
        label: intl.formatMessage({ id: label }),
        icon: (color) => <Ionicons color={color} name={icon} size={20} />,
        testID: `library-view-${mode}`,
      }))}
      size="compact"
      testID="library-view-toggle"
      value={view}
      onChange={(mode) => {
        if (mode !== view) lightImpact();
        setView(mode);
      }}
    />
  );
}

/** The Filters button, marked while any filter is on. */
function LibraryFiltersButton() {
  const intl = useIntl();
  const filtersOn = hasAppliedRecipeFilters(useAppliedLibraryFilters());

  return (
    <FiltersButton
      on={filtersOn}
      label={intl.formatMessage({ id: "common.filters.title" })}
      testID="library-filters-button"
    />
  );
}

const HEADING_CLASS = "text-foreground text-2xl font-semibold";

/** The lenses' width beside the heading unfolded, as the board draws them. */
const UNFOLDED_LENSES_WIDTH = 306;

/** The Library's heading word, rolling to the lens's word the way the lens moved in LIBRARY_TYPE_FILTERS. */
function LibraryHeading({
  type,
  reserveWidest,
}: {
  type: LibraryTypeFilter;
  reserveWidest: boolean;
}) {
  const intl = useIntl();
  const index = LIBRARY_TYPE_FILTERS.indexOf(type);
  const [shown, setShown] = useState({ index, rising: true });

  if (shown.index !== index) setShown({ index, rising: index > shown.index });

  return (
    <View testID="library-heading">
      {/* As wide as the longest word, so the lenses beside it stay under the finger. */}
      {reserveWidest ? (
        <View aria-hidden className="h-0 opacity-0">
          {LIBRARY_TYPE_FILTERS.map((word) => (
            <Text key={word} className={HEADING_CLASS} numberOfLines={1}>
              {intl.formatMessage({ id: HEADING_KEYS[word] })}
            </Text>
          ))}
        </View>
      ) : null}
      <RollingText
        className={HEADING_CLASS}
        growth="end"
        rising={shown.rising}
        value={intl.formatMessage({ id: HEADING_KEYS[type] })}
      />
    </View>
  );
}

/** The All, Recipes and Cookbooks switch. */
function LibraryLenses() {
  const intl = useIntl();
  const type = useLibraryFilters((state) => state.filters.libraryType);
  const setFilters = useLibraryFilters((state) => state.setFilters);

  return (
    <Segmented
      segments={LIBRARY_TYPE_FILTERS.map((value) => ({
        value,
        label: intl.formatMessage({ id: `recipes.dashboard.libraryType.${value}` }),
        testID: `library-lens-${value}`,
      }))}
      testID="library-lenses"
      value={type}
      onChange={(next) => {
        if (next !== type) lightImpact();
        setFilters({ libraryType: next });
      }}
    />
  );
}

/**
 * The Library's heading, lenses and grid or list toggle, on one row unfolded. `scoped`, for a
 * cookbook's page, keeps only the toggle and Filters, at the page's right.
 */
export function LibraryHeader({ scoped = false }: { scoped?: boolean }) {
  const type = useLibraryFilters((state) => state.filters.libraryType);
  const { unfolded } = useWindowLayout();

  if (scoped) {
    return (
      <View className="flex-row items-center justify-end gap-2 px-5 pt-[18px] pb-3.5">
        <ViewToggle />
        <LibraryFiltersButton />
      </View>
    );
  }

  if (unfolded) {
    return (
      <View className="flex-row items-center gap-5 px-5 pt-7 pb-4">
        <LibraryHeading reserveWidest type={type} />
        <View style={{ width: UNFOLDED_LENSES_WIDTH }}>
          <LibraryLenses />
        </View>
        <View className="ml-auto">
          <ViewToggle />
        </View>
      </View>
    );
  }

  return (
    <View className="gap-3.5 pt-7 pb-4">
      <View className="flex-row items-center justify-between px-5">
        <LibraryHeading reserveWidest={false} type={type} />
        <ViewToggle />
      </View>
      <View className="px-5">
        <LibraryLenses />
      </View>
    </View>
  );
}

/** Filters as a native bar item, marked while any filter is on. */
export function useFiltersItem(): HeaderItem {
  const intl = useIntl();
  const router = useRouter();
  const filtersOn = hasAppliedRecipeFilters(useAppliedLibraryFilters());
  const label = intl.formatMessage({ id: "common.filters.title" });

  return {
    type: "button",
    label,
    accessibilityLabel: label,
    identifier: "library-filters-button",
    icon: { type: "sfSymbol", name: "line.3.horizontal.decrease" },
    selected: filtersOn,
    onPress: () => router.push("/filters"),
  };
}
