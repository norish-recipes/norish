"use client";

import { useRouter } from "next/navigation";
import { ArrowTopRightOnSquareIcon, BookmarkIcon } from "@heroicons/react/20/solid";
import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";

import { useSharedCopy } from "@norish/shared-react/recipes";
import { cssFloatingDockPill } from "@norish/web/config/css-tokens";

const COPY_PATHS = { recipe: "/recipes", cookbook: "/cookbooks" } as const;

/** A Share Link page's one action, bottom-left: Save, or Open copy once the household has it. */
export function SharedCopyPill({ token, recipeId }: { token: string; recipeId: string | null }) {
  const t = useTranslations("recipes.savedCopy");
  const router = useRouter();
  const { available, kind, saved, save, open, isPending } = useSharedCopy(token, recipeId);

  if (!available) return null;

  return (
    <>
      {/* Room at the end of the page, so the pill never covers its last line. */}
      <div aria-hidden className="h-14 shrink-0" />
      <div className="pointer-events-none fixed start-4 bottom-[max(env(safe-area-inset-bottom),1rem)] z-50">
        <Button
          className={`pointer-events-auto shadow-xl ${cssFloatingDockPill}`}
          isPending={isPending}
          variant="primary"
          onPress={() =>
            saved ? void open((copy) => router.push(`${COPY_PATHS[copy.kind]}/${copy.id}`)) : save()
          }
        >
          {saved ? (
            <ArrowTopRightOnSquareIcon className="size-5" />
          ) : (
            <BookmarkIcon className="size-5" />
          )}
          {saved ? t("open") : kind === "cookbook" ? t("saveCookbook") : t("save")}
        </Button>
      </div>
    </>
  );
}
