"use client";

import type { ReactNode } from "react";
import { Card } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { DeviceKind } from "@norish/shared/contracts/zod/device-preferences";

import { ReadonlyRecipeNotes } from "./readonly-recipe-sections";

/** The ingredients card's frame, for the page and a share link; the caller brings the controls and the list. */
export function IngredientsCard({
  layout,
  controls,
  children,
}: {
  layout: DeviceKind;
  controls: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations("recipes.detail");
  const desktop = layout === "desktop";

  return (
    <Card className="rounded-2xl">
      <Card.Content className={desktop ? "space-y-4 p-6" : "space-y-4 p-5"}>
        <div
          className={
            desktop
              ? "flex flex-col justify-between gap-4 xl:flex-row xl:items-center"
              : "flex items-center justify-between gap-2"
          }
        >
          <h2 className="text-lg font-semibold">{t("ingredients")}</h2>
          <div
            className={
              desktop ? "flex flex-wrap items-center gap-2" : "flex shrink-0 items-center gap-1"
            }
          >
            {controls}
          </div>
        </div>
        {children}
      </Card.Content>
    </Card>
  );
}

/** The steps card's frame, for the page and a share link; the caller brings the list. */
export function StepsCard({ layout, children }: { layout: DeviceKind; children: ReactNode }) {
  const t = useTranslations("recipes.detail");

  return (
    <Card className="rounded-2xl">
      {layout === "desktop" ? (
        <>
          <Card.Header className="flex-row items-center justify-between px-6 pt-6 text-left">
            <h2 className="text-lg font-semibold">{t("steps")}</h2>
          </Card.Header>
          <Card.Content className="px-3 pt-2 pb-4 text-left">{children}</Card.Content>
        </>
      ) : (
        <Card.Content className="space-y-4 p-5 text-left">
          <h2 className="text-lg font-semibold">{t("steps")}</h2>
          {/* The step numbers line up with the heading. */}
          <div className="-mx-3">{children}</div>
        </Card.Content>
      )}
    </Card>
  );
}

/** The notes card, for the page and a share link. */
export function NotesTextCard({ notes }: { notes: string }) {
  const t = useTranslations("recipes.detail");

  return (
    <Card className="rounded-2xl">
      <Card.Header className="flex-row items-center justify-between px-6 pt-6 text-left">
        <h2 className="text-lg font-semibold">{t("notes")}</h2>
      </Card.Header>
      <Card.Content className="p-6 pt-0">
        <ReadonlyRecipeNotes notes={notes} />
      </Card.Content>
    </Card>
  );
}
