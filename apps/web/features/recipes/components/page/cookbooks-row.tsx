"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { CookbookIconSolid } from "@/components/cookbooks/cookbook-icon";
import MiniCookbooks from "@/components/Panel/consumers/mini-cookbooks";
import { CreditDisc } from "@/features/recipes/components/read-only/credits-card";
import { withOrigin } from "@/lib/back-destination";
import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";

import { useLoadedPageRecipe, useRecipeCookbooksQuery } from "@norish/shared-react/recipes";

/** The cookbooks a recipe is in, each opening its page, with Manage at the row's end. */
export default function CookbooksRow() {
  const recipe = useLoadedPageRecipe();
  const t = useTranslations("recipes.cookbooks");
  const tActions = useTranslations("recipes.actions");
  const [panelOpen, setPanelOpen] = useState(false);
  const { cookbooks } = useRecipeCookbooksQuery(recipe.id);

  if (cookbooks.length === 0) return null;

  return (
    <>
      <div className="flex min-h-14 items-center gap-3 py-2" data-testid="cookbooks-card">
        <CreditDisc>
          <CookbookIconSolid className="size-4" />
        </CreditDisc>
        <div className="min-w-0 flex-1">
          <p className="text-muted text-sm">{tActions("cookbooks")}</p>
          <p className="text-base font-semibold break-words">
            {cookbooks.map((cookbook, index) => (
              <Fragment key={cookbook.id}>
                {index > 0 && ", "}
                <Link
                  className="text-foreground no-underline hover:underline"
                  data-cookbook-chip={cookbook.title}
                  href={withOrigin(`/cookbooks/${cookbook.id}`, `/recipes/${recipe.id}`)}
                >
                  {cookbook.title}
                </Link>
              </Fragment>
            ))}
          </p>
        </div>
        <Button
          className="rounded-full"
          data-testid="file-into-cookbook"
          size="sm"
          variant="tertiary"
          onPress={() => setPanelOpen(true)}
        >
          {t("manage")}
        </Button>
      </div>

      <MiniCookbooks open={panelOpen} recipeIds={[recipe.id]} onOpenChange={setPanelOpen} />
    </>
  );
}
