"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { HouseholdCopyPill } from "@/components/recipes/shared-copy-pill";
import ShareLinkPanel from "@/components/share-link-panel";
import { SharedFromChip } from "@/components/shared/household-mark";
import { NotFoundView } from "@/components/shared/not-found-view";
import { PillMenuItem } from "@/components/shared/pill-menu-item";
import CookbookMembers from "@/features/library/components/grid/cookbook-members";
import { RecipeViewModeTabs } from "@/features/library/components/header";
import CookbookHeader, {
  COOKBOOK_HEADING_ID,
} from "@/features/library/components/header/cookbook-header";
import {
  CookbookAddRecipesPanel,
  CookbookEditPanel,
  DeleteCookbookModal,
} from "@/features/library/components/panels";
import { CookbookSelectionBar } from "@/features/library/components/selection/cookbook-selection-bar";
import CookbookSkeleton from "@/features/library/components/skeleton/cookbook-skeleton";
import {
  EllipsisHorizontalIcon,
  PencilSquareIcon,
  PlusIcon,
  ShareIcon,
  TrashIcon,
} from "@heroicons/react/16/solid";
import { Button, Dropdown, Tabs } from "@heroui/react";
import { useTranslations } from "next-intl";

import { useRecipePermissions } from "@norish/shared-react/reader";
import {
  useCookbookQuery,
  useCookbooksMutations,
  useShareLinkSubscription,
} from "@norish/shared-react/recipes";
import { cssHeaderIcon, cssHeaderIconControl } from "@norish/web/config/css-tokens";

/**
 * A cookbook's own page: its own address, so it can be linked, bookmarked and
 * reached with the back button.
 *
 * Its members render through the Library's grid in the reader's grid or list
 * (the Library's own Device Preference), under their own sort, search and
 * filters. The title carries the same
 * Rename and Delete the card carries, so a name can be fixed without leaving
 * the thing being renamed.
 */
export function CookbookScreen({ cookbookId }: { cookbookId: string }) {
  const router = useRouter();
  const t = useTranslations("recipes.cookbooks");
  const tActions = useTranslations("recipes.actions");
  const { cookbook, isNotFound } = useCookbookQuery(cookbookId);
  const { deleteCookbook } = useCookbooksMutations();
  const { canEditRecipe, canDeleteRecipe, sharedFrom: sharedFromOf } = useRecipePermissions();
  const tCopy = useTranslations("recipes.savedCopy");
  const [menuOpen, setMenuOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  useShareLinkSubscription({ kind: "cookbook", id: cookbookId });

  const handleDelete = () => {
    if (!cookbook) return;
    setDeleteOpen(false);
    deleteCookbook({ id: cookbook.id, version: cookbook.version });
    router.push("/");
  };

  if (isNotFound) {
    return <NotFoundView message={t("notFoundHint")} title={t("notFound")} />;
  }

  if (!cookbook) return <CookbookSkeleton />;

  // Cookbooks answer to the recipe permission policy (ADR-0027).
  const canEdit = canEditRecipe(cookbook.householdId);
  const canDelete = canDeleteRecipe(cookbook.householdId);
  const sharedFrom = sharedFromOf(cookbook.householdId);

  return (
    <section aria-labelledby={COOKBOOK_HEADING_ID} className="flex min-h-0 flex-1 flex-col">
      <RecipeViewModeTabs>
        <CookbookHeader
          actions={
            sharedFrom ? (
              <SharedFromChip
                label={tCopy("sharedBy", { name: sharedFrom.name })}
                name={sharedFrom.name}
              />
            ) : (
              (canEdit || canDelete) && (
                <Dropdown isOpen={menuOpen} onOpenChange={setMenuOpen}>
                  <Button
                    isIconOnly
                    aria-label={t("options")}
                    className={`transition active:scale-95 ${cssHeaderIconControl}`}
                    size="md"
                    variant="tertiary"
                  >
                    <EllipsisHorizontalIcon className={cssHeaderIcon} />
                  </Button>
                  <Dropdown.Popover className="bg-overlay z-[500]" placement="bottom end">
                    <Dropdown.Menu aria-label={t("options")}>
                      {/* The menu closes before the action runs, so its items cannot rebuild
                        mid-exit and steal focus from the panel the action opens. */}
                      {canEdit ? (
                        <PillMenuItem
                          icon={<PlusIcon className="size-4" />}
                          id="add"
                          label={t("addRecipes")}
                          onPress={() => {
                            setMenuOpen(false);
                            setAddOpen(true);
                          }}
                        />
                      ) : null}
                      {canEdit ? (
                        <PillMenuItem
                          icon={<PencilSquareIcon className="size-4" />}
                          id="edit"
                          label={t("editTitle")}
                          onPress={() => {
                            setMenuOpen(false);
                            setEditOpen(true);
                          }}
                        />
                      ) : null}
                      {canEdit ? (
                        <PillMenuItem
                          icon={<ShareIcon className="size-4" />}
                          id="share"
                          label={tActions("share")}
                          onPress={() => {
                            setMenuOpen(false);
                            setShareOpen(true);
                          }}
                        />
                      ) : null}
                      {canDelete ? (
                        <PillMenuItem
                          danger
                          icon={<TrashIcon className="size-4" />}
                          id="delete"
                          label={t("deleteTitle")}
                          onPress={() => {
                            setMenuOpen(false);
                            setDeleteOpen(true);
                          }}
                        />
                      ) : null}
                    </Dropdown.Menu>
                  </Dropdown.Popover>
                </Dropdown>
              )
            )
          }
          cookbook={cookbook}
        />

        <Tabs.Panel className="mt-0 min-h-0 flex-1 p-0" id="grid">
          <CookbookMembers cookbookId={cookbookId} variant="grid" />
        </Tabs.Panel>
        <Tabs.Panel className="mt-0 min-h-0 flex-1 p-0" id="list">
          <CookbookMembers cookbookId={cookbookId} variant="list" />
        </Tabs.Panel>
      </RecipeViewModeTabs>
      <CookbookSelectionBar cookbook={cookbook} />

      <CookbookEditPanel cookbook={cookbook} open={editOpen} onOpenChange={setEditOpen} />

      <CookbookAddRecipesPanel cookbook={cookbook} open={addOpen} onOpenChange={setAddOpen} />

      <ShareLinkPanel
        name={cookbook.title}
        open={shareOpen}
        target={{ kind: "cookbook", id: cookbook.id }}
        onOpenChange={setShareOpen}
      />

      <HouseholdCopyPill id={cookbook.id} kind="cookbook" shared={sharedFrom !== null} />

      <DeleteCookbookModal
        isOpen={deleteOpen}
        title={cookbook.title}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
      />
    </section>
  );
}
