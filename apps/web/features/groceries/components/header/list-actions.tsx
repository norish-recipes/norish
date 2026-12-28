"use client";

import { useState } from "react";
import AddPlannedMeals from "@/components/Panel/consumers/add-planned-meals";
import UiSwitch from "@/components/shared/ui-switch";
import { ClearGroceriesModal } from "@/features/groceries/components/list/clear-groceries-modal";
import { useWakeLockSupported } from "@/hooks/use-wake-lock";
import {
  BookOpenIcon,
  BuildingStorefrontIcon,
  CheckIcon,
  Cog6ToothIcon,
  PlusIcon,
  TrashIcon,
} from "@heroicons/react/16/solid";
import { Button, Dropdown, Header, Label, Separator } from "@heroui/react";
import { useTranslations } from "next-intl";

import {
  useGroceriesMutations,
  useGroceriesUiStore,
  useGroceryIds,
  useHasGroceries,
} from "@norish/shared-react/groceries";
import { useDevicePreference } from "@norish/shared-react/reader";
import {
  cssHeaderControl,
  cssHeaderIcon,
  cssHeaderIconControl,
} from "@norish/web/config/css-tokens";

/** A phone's two controls are the halves of one pill. */
const GROUPED = "max-md:w-9 max-md:px-0";

/** A fork and a knife: Heroicons draws no cutlery. */
function CutleryIcon({ className }: { className: string }) {
  return (
    <svg
      aria-hidden
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2.2"
      viewBox="0 0 24 24"
    >
      <path d="M5 3v6a3 3 0 0 0 6 0V3M8 3v18M17 21V3c-2 1-3 4-3 7s1 4 3 4" />
    </svg>
  );
}

/**
 * The list view's own controls, on the right of the Groceries header: adding planned meals, the
 * desktop add button and the menu with the view mode, grouping and stores.
 */
export function GroceriesListActions() {
  // A boolean, so an add or a removal doesn't re-render the menu.
  const hasGroceries = useHasGroceries();
  const [plannedMealsOpen, setPlannedMealsOpen] = useState(false);
  const [clearListOpen, setClearListOpen] = useState(false);
  const [viewMode, setViewMode] = useDevicePreference("groceryViewMode");
  const [groupSimilarIngredients, setGroupSimilarIngredients] =
    useDevicePreference("groceryGroupSimilar");
  const wakeLockSupported = useWakeLockSupported();
  const [keepScreenOn, setKeepScreenOn] = useDevicePreference("groceryKeepScreenOn");
  const setAddGroceryPanelOpen = useGroceriesUiStore((state) => state.setAddGroceryPanelOpen);
  const setStoreManagerOpen = useGroceriesUiStore((state) => state.setStoreManagerOpen);
  const t = useTranslations("groceries.page");

  return (
    <>
      {/* On a phone one group, the two apart from `md`. */}
      <div className="flex items-center md:gap-2">
        <Button
          className={`max-md:border-border rounded-full font-medium max-md:rounded-e-none max-md:border-e md:px-3 ${cssHeaderControl} ${GROUPED}`}
          size="md"
          variant="tertiary"
          onPress={() => setPlannedMealsOpen(true)}
        >
          <CutleryIcon className={cssHeaderIcon} />
          <span className="sr-only md:not-sr-only">{t("plannedMeals")}</span>
        </Button>
        {/* Settings dropdown with view mode and store management */}
        <Dropdown>
          <Button
            isIconOnly
            aria-label={t("viewMode")}
            className={`max-md:rounded-s-none ${cssHeaderIconControl} ${GROUPED}`}
            size="md"
            variant="tertiary"
          >
            <Cog6ToothIcon className={cssHeaderIcon} />
          </Button>
          <Dropdown.Popover className="bg-overlay">
            <Dropdown.Menu aria-label={t("viewMode")}>
              <Dropdown.Section>
                <Header>{t("viewMode")}</Header>
                <Dropdown.Item
                  key="view-store"
                  id="view-store"
                  textValue={t("viewByStore")}
                  onPress={() => setViewMode("store")}
                >
                  {<BuildingStorefrontIcon className="h-4 w-4" />}
                  <Label>{t("viewByStore")}</Label>
                  {viewMode === "store" ? <CheckIcon className="text-accent h-4 w-4" /> : null}
                </Dropdown.Item>
                <Dropdown.Item
                  key="view-recipe"
                  id="view-recipe"
                  textValue={t("viewByRecipe")}
                  onPress={() => setViewMode("recipe")}
                >
                  {<BookOpenIcon className="h-4 w-4" />}
                  <Label>{t("viewByRecipe")}</Label>
                  {viewMode === "recipe" ? <CheckIcon className="text-accent h-4 w-4" /> : null}
                </Dropdown.Item>
              </Dropdown.Section>
              <Separator />
              <Dropdown.Section className={viewMode !== "store" ? "hidden" : undefined}>
                <Header>{t("storeViewOptions")}</Header>
                <Dropdown.Item
                  key="group-similar"
                  id="group-similar"
                  textValue={t("groupIngredients")}
                  onPress={() => setGroupSimilarIngredients(!groupSimilarIngredients)}
                >
                  <Label>{t("groupIngredients")}</Label>
                  {
                    <UiSwitch
                      aria-label={t("groupIngredients")}
                      isSelected={groupSimilarIngredients}
                      size="sm"
                      onValueChange={setGroupSimilarIngredients}
                    />
                  }
                </Dropdown.Item>
              </Dropdown.Section>
              {viewMode === "store" ? <Separator /> : null}
              <Dropdown.Section>
                {wakeLockSupported && (
                  <Dropdown.Item
                    key="keep-screen-on"
                    id="keep-screen-on"
                    textValue={t("keepScreenOn")}
                    onPress={() => setKeepScreenOn(!keepScreenOn)}
                  >
                    <Label>{t("keepScreenOn")}</Label>
                    <UiSwitch
                      aria-label={t("keepScreenOn")}
                      isSelected={keepScreenOn}
                      size="sm"
                      onValueChange={setKeepScreenOn}
                    />
                  </Dropdown.Item>
                )}
                <Dropdown.Item
                  key="manage-stores"
                  id="manage-stores"
                  textValue={t("manageStores")}
                  onPress={() => setStoreManagerOpen(true)}
                >
                  {<Cog6ToothIcon className="h-4 w-4" />}
                  <Label>{t("manageStores")}</Label>
                </Dropdown.Item>
                {hasGroceries && (
                  <Dropdown.Item
                    key="clear-list"
                    className="text-danger"
                    id="clear-list"
                    textValue={t("clearList")}
                    variant="danger"
                    onPress={() => setClearListOpen(true)}
                  >
                    {<TrashIcon className="h-4 w-4" />}
                    <Label>{t("clearList")}</Label>
                  </Dropdown.Item>
                )}
              </Dropdown.Section>
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
      </div>
      {/* Desktop add button: Full text with icon */}
      <Button
        className={`hidden rounded-full px-3 font-medium md:flex ${cssHeaderControl}`}
        size="md"
        variant="primary"
        onPress={() => setAddGroceryPanelOpen(true)}
      >
        {<PlusIcon className={cssHeaderIcon} />}
        {t("addItem")}
      </Button>
      <AddPlannedMeals open={plannedMealsOpen} onOpenChange={setPlannedMealsOpen} />
      <ClearList isOpen={clearListOpen} onClose={() => setClearListOpen(false)} />
    </>
  );
}

/** The whole list's clear modal, which reads the list's ids only while it is open. */
function ClearList({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const groceryIds = useGroceryIds(isOpen);
  const { clearGroceries } = useGroceriesMutations();

  return (
    <ClearGroceriesModal
      isOpen={isOpen}
      itemCount={groceryIds.length}
      scopeName={null}
      onClose={onClose}
      onConfirm={() => clearGroceries(groceryIds)}
    />
  );
}
