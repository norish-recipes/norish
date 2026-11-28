"use client";

import HeartButton from "@/components/shared/heart-button";
import { SharedFromChip } from "@/components/shared/household-mark";
import { EllipsisHorizontalIcon } from "@heroicons/react/20/solid";
import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";

interface RecipeMetadataProps {
  onOptionsPress?: () => void;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  /** The household a shared recipe comes from, marked where the heart would be. */
  sharedFrom?: string | null;
}
export default function RecipeMetadata({
  onOptionsPress,
  isFavorite = false,
  onToggleFavorite,
  sharedFrom,
}: RecipeMetadataProps) {
  const t = useTranslations("recipes.card");
  const tCopy = useTranslations("recipes.savedCopy");

  return (
    <>
      {sharedFrom ? (
        <div className="absolute top-2 left-2 z-20">
          <SharedFromChip label={tCopy("sharedBy", { name: sharedFrom })} name={sharedFrom} />
        </div>
      ) : null}
      {/* Heart button - top left (only shown when favorited) */}
      {onToggleFavorite && !sharedFrom && (
        <div className="pointer-events-auto absolute top-2 left-2 z-20">
          <HeartButton
            hideWhenNotFavorite
            showBackground
            isFavorite={isFavorite}
            size="md"
            onToggle={onToggleFavorite}
          />
        </div>
      )}

      {/* Right side: the options button, from tablet width up */}
      <div className="pointer-events-auto absolute top-2 right-2 z-20 flex items-center gap-2">
        {onOptionsPress && (
          <Button
            isIconOnly
            aria-label={t("recipeOptions")}
            className="bg-surface text-foreground hidden h-6 w-6 min-w-0 p-0 shadow-md md:flex"
            size="sm"
            variant="tertiary"
            onPress={onOptionsPress}
          >
            <EllipsisHorizontalIcon className="h-4 w-4" />
          </Button>
        )}
      </div>
    </>
  );
}
