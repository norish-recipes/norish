"use client";

import { useSearchParams } from "next/navigation";
import { cookbookIdFromPath, recipeIdFromPath, safeOrigin } from "@/lib/back-destination";
import { useTranslations } from "next-intl";

import type { LibraryTypeFilter } from "@norish/shared/contracts";
import { useCookbookQuery, useHeldRecipeName } from "@norish/shared-react/recipes";

type BackDestination = { href: string; label: string };

/** The way back, named, to the origin the URL carries; with none, the Library by its lens
 * (`libraryType`), or plain Back from a page it does not list (`listed` false). */
export function useBackDestination(libraryType: LibraryTypeFilter, listed = true): BackDestination {
  const t = useTranslations("recipes.back");
  const from = safeOrigin(useSearchParams().get("from"));

  const cookbookId = cookbookIdFromPath(from);
  const recipeId = recipeIdFromPath(from);

  // Enabled only when the origin is a cookbook. Coming from one means its row
  // is already cached, so this normally answers without a request.
  const { cookbook } = useCookbookQuery(cookbookId ?? "", { enabled: Boolean(cookbookId) });

  // A reader who came from a recipe has it cached.
  const recipeName = useHeldRecipeName(recipeId);

  if (cookbookId) {
    return {
      href: from!,
      label: cookbook ? t("named", { name: cookbook.title }) : t("cookbook"),
    };
  }

  if (recipeId) {
    return {
      href: from!,
      label: recipeName ? t("named", { name: recipeName }) : t("generic"),
    };
  }

  if (from && from !== "/") {
    return { href: from, label: t("generic") };
  }

  // Named by the lens rather than by the page, because that is what "/" shows.
  return { href: "/", label: listed ? t(libraryType) : t("generic") };
}
