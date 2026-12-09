"use client";

import type { ReactNode } from "react";
import { Card } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { DeviceKind } from "@norish/shared/contracts/zod/device-preferences";

import { ReadonlyRecipeNotes } from "./readonly-recipe-sections";
import { SectionFrame } from "./section-frame";

/** The ingredients card's frame, for the page and a share link; the caller brings the controls and the list. */
export function IngredientsCard({
  kind,
  controls,
  children,
}: {
  kind: DeviceKind;
  controls: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations("recipes.detail");
  const desktop = kind === "desktop";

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
export function StepsCard({ children }: { children: ReactNode }) {
  const t = useTranslations("recipes.detail");

  return <SectionFrame title={t("steps")}>{children}</SectionFrame>;
}

/** The notes card, for the page and a share link. */
export function NotesTextCard({ notes }: { notes: string }) {
  const t = useTranslations("recipes.detail");

  return (
    <SectionFrame title={t("notes")}>
      <div className="text-base leading-relaxed">
        <ReadonlyRecipeNotes notes={notes} />
      </div>
    </SectionFrame>
  );
}
