"use client";

import type { ReactNode } from "react";
import { Fragment, useRef, useState } from "react";
import { Tabs } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { RecipeSection, RecipeTab, RecipeTabKey } from "@norish/shared-react/reader";

type RenderSection = (section: RecipeSection) => ReactNode;

/**
 * The recipe's tabs. One tab draws no switch; panels stay mounted, so a ticked row or a done step
 * outlives a switch. `scrollBack` returns to the switch when it was scrolled past.
 */
export function RecipeTabs({
  tabs,
  renderSection,
  scrollBack = false,
}: {
  tabs: RecipeTab[];
  renderSection: RenderSection;
  scrollBack?: boolean;
}) {
  const t = useTranslations("recipes.detail");
  const [picked, setPicked] = useState<RecipeTabKey | null>(null);
  const switchRef = useRef<HTMLDivElement>(null);
  const first = tabs[0];

  if (!first) return null;

  const selected = tabs.find((tab) => tab.key === picked)?.key ?? first.key;

  const select = (key: RecipeTabKey) => {
    setPicked(key);
    const element = switchRef.current;

    if (scrollBack && element && element.getBoundingClientRect().top < 0) {
      element.scrollIntoView({ block: "start" });
    }
  };

  return (
    <Tabs
      className="w-full gap-3"
      selectedKey={selected}
      onSelectionChange={(key) => select(key as RecipeTabKey)}
    >
      <div
        ref={switchRef}
        className="scroll-mt-[calc(env(safe-area-inset-top)+0.5rem)]"
        hidden={tabs.length < 2}
      >
        <Tabs.ListContainer>
          <Tabs.List aria-label={t("sections")}>
            {tabs.map(({ key }) => (
              <Tabs.Tab key={key} id={key}>
                {t(key)}
                <Tabs.Indicator />
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>
      </div>
      {tabs.map(({ key, sections }) => (
        <Tabs.Panel
          key={key}
          shouldForceMount
          className="flex flex-col gap-4 p-0 data-[inert]:hidden"
          id={key}
        >
          {sections.map((section) => (
            <Fragment key={section}>{renderSection(section)}</Fragment>
          ))}
        </Tabs.Panel>
      ))}
    </Tabs>
  );
}

/** Where the desktop ingredients stick: under the app's navbar, at a shared page's top, or not. */
const STICKY = {
  app: "sticky top-24 max-h-[calc(100dvh-7rem)]",
  shared: "sticky top-4 max-h-[calc(100dvh-2rem)]",
  static: "",
};

/**
 * The desktop's two equal columns: the header and the sticky ingredients, then the photo and the
 * other tabs.
 */
export function RecipeColumns({
  header,
  media,
  tabs,
  renderSection,
  page,
}: {
  header: ReactNode;
  media: ReactNode;
  tabs: RecipeTab[];
  renderSection: RenderSection;
  page: keyof typeof STICKY;
}) {
  const ingredients = tabs.some((tab) => tab.key === "ingredients");

  return (
    <div className="grid gap-6 md:grid-cols-2" data-testid="recipe-columns">
      <div className="flex min-w-0 flex-col gap-6">
        {header}
        {ingredients && (
          <div className={`flex flex-col ${STICKY[page]}`}>{renderSection("ingredients")}</div>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        {media}
        <RecipeTabs
          renderSection={renderSection}
          tabs={tabs.filter((tab) => tab.key !== "ingredients")}
        />
      </div>
    </div>
  );
}
