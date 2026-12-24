"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { SettingsAccordion, SettingsCard } from "@/components/settings/settings-card";
import { Note } from "@/components/shared/note";
import { useAIKeyRejections } from "@/hooks/use-ai-key-rejections";
import { SparklesIcon } from "@heroicons/react/24/outline";
import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { AISectionId } from "../../lib/ai-section-state";
import { useAISections } from "../../hooks/use-ai-sections";
import { AccordionSection } from "../accordion-section";
import IngredientCatalogueForm from "../catalogue/ingredient-catalogue-form";
import AIConfigForm from "./ai-config-form";
import DecisionModelForm from "./decision-model-form";
import ImageGenerationForm from "./image-generation-form";
import PromptsForm from "./prompts-form";
import RecipeDetailsForm from "./recipe-details-form";
import RecipeImportsForm from "./recipe-imports-form";
import TranscriptionForm from "./transcription-form";

type Form = (props: { onDirtyChange: (isDirty: boolean) => void }) => ReactNode;

const GROUPS: { id: "connections" | "whatAIDoes" | "advanced"; sections: [AISectionId, Form][] }[] =
  [
    {
      id: "connections",
      sections: [
        ["ai", AIConfigForm],
        ["transcription", TranscriptionForm],
        ["imageGeneration", ImageGenerationForm],
        ["decisionModel", DecisionModelForm],
      ],
    },
    {
      id: "whatAIDoes",
      sections: [
        ["recipeImports", RecipeImportsForm],
        ["recipeDetails", RecipeDetailsForm],
        ["ingredientCatalogue", IngredientCatalogueForm],
      ],
    },
    { id: "advanced", sections: [["prompts", PromptsForm]] },
  ];

/** The message block each section's title and subtitle come from. */
const messageBlockOf = (id: AISectionId) => (id === "ai" ? "aiConfig" : id);

const domId = (id: string) => `ai-section-${id}`;

/** Keeps the section in the URL, so a reload or a copied link opens it again. */
function linkTo(id: string | null) {
  const { pathname, search } = window.location;

  window.history.replaceState(null, "", `${pathname}${search}${id ? `#${id}` : ""}`);
}

export default function AIProcessingCard() {
  const t = useTranslations("settings.admin.aiProcessing");
  const keyRejections = useAIKeyRejections();
  const sections = useAISections();
  const [open, setOpen] = useState<Set<string>>(() => new Set());

  const show = (id: string) => {
    setOpen((current) => new Set(current).add(id));
    linkTo(id);
    requestAnimationFrame(() => {
      const heading = document.getElementById(domId(id));

      heading?.scrollIntoView({ block: "start" });
      heading?.querySelector("button")?.focus({ preventScroll: true });
    });
  };

  // The server never sees the hash: read after the first render, and again when it changes.
  useEffect(() => {
    const openLinked = () => {
      const id = window.location.hash.slice(1);

      if (GROUPS.some((group) => group.sections.some(([section]) => section === id))) show(id);
    };
    // A frame later, once the rows are laid out and can be scrolled to.
    const frame = requestAnimationFrame(openLinked);

    window.addEventListener("hashchange", openLinked);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", openLinked);
    };
  }, []);

  const handleExpandedChange = (keys: Set<string | number>) => {
    const next = new Set([...keys].map(String));
    const added = [...next].find((key) => !open.has(key));

    if (added) linkTo(added);
    else if (!next.has(window.location.hash.slice(1))) linkTo(null);
    setOpen(next);
  };

  return (
    <SettingsCard description={t("description")} icon={SparklesIcon} title={t("title")}>
      {keyRejections && (
        <Note status="danger" title={keyRejections.title}>
          {keyRejections.description}
        </Note>
      )}
      {GROUPS.map((group) => (
        <section key={group.id} className="flex flex-col gap-2">
          <div>
            <h3 className="text-base font-semibold">{t(`groups.${group.id}`)}</h3>
            <p className="text-muted text-sm">{t(`groups.${group.id}Description`)}</p>
          </div>
          <SettingsAccordion expandedKeys={open} onExpandedChange={handleExpandedChange}>
            {group.sections.map(([id, SectionForm]) => {
              const { value, needs, fixes } = sections[id];

              return (
                <AccordionSection
                  key={id}
                  domId={domId(id)}
                  id={id}
                  needs={needs}
                  subtitle={t(`${messageBlockOf(id)}.subtitle`)}
                  title={t(`${messageBlockOf(id)}.title`)}
                  value={value}
                >
                  {(onDirtyChange) => (
                    <div className="flex flex-col gap-4">
                      {fixes?.map((fix) => (
                        <Note key={fix.target}>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span>{fix.note}</span>
                            <Button size="sm" variant="tertiary" onPress={() => show(fix.target)}>
                              {fix.action}
                            </Button>
                          </div>
                        </Note>
                      ))}
                      <SectionForm onDirtyChange={onDirtyChange} />
                    </div>
                  )}
                </AccordionSection>
              );
            })}
          </SettingsAccordion>
        </section>
      ))}
    </SettingsCard>
  );
}
