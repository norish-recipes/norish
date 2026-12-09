"use client";

import { useTranslations } from "next-intl";

import { ReadonlyRecipeNotes } from "./readonly-recipe-sections";
import { SectionFrame } from "./section-frame";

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
