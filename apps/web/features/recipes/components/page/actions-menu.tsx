"use client";

import type { PillMenuItemProps } from "@/components/shared/pill-menu-item";
import React, { useEffect, useEffectEvent } from "react";
import { useRouter } from "next/navigation";
import { CookbookIconSolid } from "@/components/cookbooks/cookbook-icon";
import MiniCalendar from "@/components/Panel/consumers/mini-calendar";
import MiniCookbooks from "@/components/Panel/consumers/mini-cookbooks";
import MiniGroceries from "@/components/Panel/consumers/mini-groceries";
import ShareLinkPanel from "@/components/share-link-panel";
import { DeleteRecipeModal } from "@/components/shared/delete-recipe-modal";
import { PillMenuItem } from "@/components/shared/pill-menu-item";
import { useRecipeEnrichment } from "@/features/recipes/hooks/use-recipe-enrichment";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useRecipesMutations } from "@/hooks/use-recipes-mutations";
import {
  CalendarDaysIcon,
  DevicePhoneMobileIcon,
  EllipsisHorizontalIcon,
  PencilSquareIcon,
  PrinterIcon,
  ShareIcon,
  ShoppingCartIcon,
  SparklesIcon,
  Squares2X2Icon,
  TrashIcon,
} from "@heroicons/react/16/solid";
import { Button, Dropdown, useOverlayState } from "@heroui/react";
import { useTranslations } from "next-intl";
import { twMerge } from "tailwind-merge";

import type { DeviceKind } from "@norish/shared/contracts/zod/device-preferences";
import type { RecipeEnrichmentKind } from "@norish/shared/lib/recipe-enrichment";
import {
  useActiveAllergies,
  useArrangeDraft,
  usePermissions,
  useRights,
} from "@norish/shared-react/reader";
import { useLoadedPageRecipe } from "@norish/shared-react/recipes";
import { cssAIGradientText, cssAIIconColor } from "@norish/web/config/css-tokens";

import { ArrangePanel } from "./arrange-panel";
import { usePageWakeLock } from "./page-wake-lock";

type Props = {
  id: string;
  /** The page this menu sits on, the one Arrange page edits. */
  pageKind: DeviceKind;
  onPrint: () => void;
  /** Lets a caller draw the trigger as chrome floating on the recipe photo. */
  buttonClassName?: string;
};
type MenuItem = Omit<PillMenuItemProps, "id"> & { key: string };
export default function ActionsMenu({ id, pageKind, buttonClassName, onPrint }: Props) {
  const [isDropdownOpen, setIsDropdownOpen] = React.useState(false);
  const [openCalendar, setOpenCalendar] = React.useState(false);
  const [openGroceries, setOpenGroceries] = React.useState(false);
  const [openCookbooks, setOpenCookbooks] = React.useState(false);
  const [openSharePanel, setOpenSharePanel] = React.useState(false);
  const [openArrange, setOpenArrange] = React.useState(false);

  const {
    isOpen: isDeleteModalOpen,
    open: onDeleteModalOpen,
    close: onDeleteModalClose,
  } = useOverlayState();
  const router = useRouter();

  const isAIEnabled = usePermissions((p) => p.isAIEnabled);
  const { deleteRecipes } = useRecipesMutations();
  const recipe = useLoadedPageRecipe();
  const { canUse, canEdit, canDelete } = useRights().of(recipe);
  const arrange = useArrangeDraft(pageKind);
  // Both page trees mount; only the one the window's width shows (Tailwind's md) is on screen.
  const onScreen = useMediaQuery("(min-width: 48rem)") === (pageKind === "desktop");
  const enrichment = useRecipeEnrichment(id);

  const { allergies } = useActiveAllergies();
  const { isSupported, isActive, toggle } = usePageWakeLock();

  const t = useTranslations("recipes.actions");
  const tPrint = useTranslations("recipes.print");
  const tEnrichment = useTranslations("recipes.enrichment");

  const cancelArrange = () => {
    arrange.cancel();
    setOpenArrange(false);
  };
  const dropDraft = useEffectEvent(() => arrange.cancel());

  // The other page kind on screen closes this one's panel and drops its draft.
  if (openArrange && !onScreen) setOpenArrange(false);
  useEffect(() => {
    if (!onScreen) dropDraft();
  }, [onScreen]);

  const handleDeleteClick = () => {
    onDeleteModalOpen();
  };

  const handleDeleteConfirm = () => {
    onDeleteModalClose();
    deleteRecipes([{ id, version: recipe.version }]);
    router.push("/");
  };

  const menuItems: MenuItem[] = [
    ...(canUse
      ? [
          {
            key: "plan",
            label: t("plan"),
            icon: <CalendarDaysIcon className="size-4" />,
            onPress: () => setOpenCalendar(true),
          },
        ]
      : []),
    {
      key: "groceries",
      label: t("groceries"),
      icon: <ShoppingCartIcon className="size-4" />,
      onPress: () => setOpenGroceries(true),
    },
    ...(canUse
      ? [
          {
            // Filing needs only use of the recipe and edit on the cookbook, so
            // this is offered to every reader who may use it (ADR-0027).
            key: "cookbooks",
            label: t("cookbooks"),
            icon: <CookbookIconSolid className="size-4" />,
            onPress: () => setOpenCookbooks(true),
          },
        ]
      : []),
  ];
  if (canEdit) {
    menuItems.push({
      key: "share",
      label: t("share"),
      icon: <ShareIcon className="size-4" />,
      onPress: () => setOpenSharePanel(true),
    });
  }
  menuItems.push({
    key: "print",
    label: tPrint("title"),
    icon: <PrinterIcon className="size-4" />,
    onPress: onPrint,
  });
  if (canEdit) {
    menuItems.push({
      key: "edit",
      label: t("edit"),
      icon: <PencilSquareIcon className="size-4" />,
      onPress: () => router.push(`/recipes/edit/${id}`),
    });
  }
  menuItems.push({
    key: "arrange",
    label: t("arrangePage"),
    icon: <Squares2X2Icon className="size-4" />,
    // Begun before the stored choices load, the draft would be the defaults.
    isDisabled: !arrange.loaded,
    onPress: () => {
      arrange.begin();
      setOpenArrange(true);
    },
  });
  if (isSupported) {
    menuItems.push({
      key: "wake-lock",
      label: isActive ? t("screenOn") : t("keepScreenOn"),
      icon: <DevicePhoneMobileIcon className="size-4" />,
      onPress: toggle,
      labelClassName: isActive ? "text-success" : "",
      iconClassName: isActive ? "text-success" : "text-muted",
    });
  }
  // Manual Recipe Enrichment needs AI enabled and edit permission; the automatic switches only
  // decide what runs on creation.
  if (isAIEnabled && canEdit) {
    // Every kind renders the same way, so the states read consistently
    // and a quiet automatic failure is still discoverable here.
    const enrichmentActions: {
      kind: RecipeEnrichmentKind;
      key: string;
      idleLabel: string;
      busyLabel: string;
      show?: boolean;
    }[] = [
      {
        kind: "auto-tagging",
        key: "auto-tag",
        idleLabel: t("autoTag"),
        busyLabel: t("autoTagging"),
      },
      {
        kind: "auto-categorization",
        key: "auto-categorize",
        idleLabel: t("autoCategorize"),
        busyLabel: t("autoCategorizing"),
      },
      {
        kind: "allergy-detection",
        key: "detect-allergies",
        idleLabel: t("detectAllergies"),
        busyLabel: t("detectingAllergies"),
        // Allergy detection needs something to look for.
        show: allergies.length > 0,
      },
      {
        kind: "nutrition-estimation",
        key: "estimate-nutrition",
        idleLabel: t("estimateNutrition"),
        busyLabel: t("estimatingNutrition"),
      },
      {
        kind: "recipe-provenance",
        key: "infer-provenance",
        idleLabel: t("inferProvenance"),
        busyLabel: t("inferringProvenance"),
      },
      {
        kind: "ingredient-linking",
        key: "link-ingredients",
        idleLabel: t("linkIngredients"),
        busyLabel: t("linkingIngredients"),
      },
      {
        // Unguarded and destructive by decision (ADR-0025): it runs on a
        // recipe that already has a photograph and replaces the primary.
        kind: "image-generation",
        key: "generate-image",
        idleLabel: t("generateImage"),
        busyLabel: t("generatingImage"),
      },
    ];

    for (const action of enrichmentActions) {
      if (action.show === false) continue;

      const state = enrichment.states[action.kind];
      const isBusy = state === "queued" || state === "processing";

      menuItems.push({
        key: action.key,
        label: isBusy ? action.busyLabel : action.idleLabel,
        icon: <SparklesIcon className="size-4" />,
        onPress: () => enrichment.request(action.kind),
        labelClassName: cssAIGradientText,
        iconClassName: cssAIIconColor,
        // A failed run stays visible and re-runnable; only an in-flight one
        // is disabled.
        description: state === "idle" ? undefined : tEnrichment(`states.${state}`),
        descriptionClassName: state === "failed" ? "text-danger" : "text-muted",
        isDisabled: isBusy,
      });
    }
  }
  if (canDelete) {
    menuItems.push({
      key: "delete",
      label: t("delete"),
      icon: <TrashIcon className="size-4" />,
      onPress: handleDeleteClick,
      danger: true,
    });
  }
  return (
    <>
      <Dropdown isOpen={isDropdownOpen} onOpenChange={setIsDropdownOpen}>
        <Button
          isIconOnly
          aria-label={t("actionsLabel")}
          className={twMerge("transition active:scale-95", buttonClassName)}
          size="sm"
          variant="tertiary"
        >
          <EllipsisHorizontalIcon className="text-muted h-5 w-5" />
        </Button>

        <Dropdown.Popover className="bg-overlay z-[500]">
          <Dropdown.Menu
            aria-label={t("actionsLabel")}
            className="scrollbar-hide max-h-[min(24rem,calc(100vh-6rem))] overflow-y-auto"
            items={menuItems}
          >
            {(item: MenuItem) => (
              <PillMenuItem
                danger={item.danger}
                description={item.description}
                descriptionClassName={item.descriptionClassName}
                icon={item.icon}
                iconClassName={item.iconClassName}
                id={item.key}
                isDisabled={item.isDisabled}
                label={item.label}
                labelClassName={item.labelClassName}
                onPress={() => {
                  setIsDropdownOpen(false);
                  item.onPress();
                }}
              />
            )}
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown>

      <MiniGroceries open={openGroceries} recipeId={id} onOpenChange={setOpenGroceries} />

      <MiniCalendar open={openCalendar} recipeId={id} onOpenChange={setOpenCalendar} />

      <MiniCookbooks open={openCookbooks} recipeIds={[id]} onOpenChange={setOpenCookbooks} />

      <ShareLinkPanel
        name={recipe.name}
        open={openSharePanel}
        target={{ kind: "recipe", id: recipe.id }}
        onOpenChange={setOpenSharePanel}
      />

      <ArrangePanel
        arrange={arrange}
        open={openArrange}
        onCancel={cancelArrange}
        onSave={async () => {
          if (await arrange.save()) setOpenArrange(false);
        }}
      />

      <DeleteRecipeModal
        isOpen={isDeleteModalOpen}
        recipeName={recipe.name}
        onClose={onDeleteModalClose}
        onConfirm={handleDeleteConfirm}
      />
    </>
  );
}
