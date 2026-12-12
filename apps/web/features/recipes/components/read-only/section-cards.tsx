"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";

import { ReadonlyRecipeNotes } from "./readonly-recipe-sections";
import { SectionFrame } from "./section-frame";

/** The notes card, for the page and a share link; `children` follows under a hairline. */
export function NotesTextCard({ notes, children }: { notes: string; children?: ReactNode }) {
  const t = useTranslations("recipes.detail");

  return (
    <SectionFrame title={t("notes")}>
      <div className="text-base leading-relaxed">
        <ReadonlyRecipeNotes notes={notes} />
      </div>
      {children ? <div className="border-border border-t pt-3">{children}</div> : null}
    </SectionFrame>
  );
}
