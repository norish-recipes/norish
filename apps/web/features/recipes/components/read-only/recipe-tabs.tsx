"use client";

import type { CSSProperties, ReactNode } from "react";
import { Fragment, useLayoutEffect, useRef } from "react";
import { Tabs } from "@heroui/react";
import { motion, useMotionValueEvent, useScroll } from "motion/react";
import { useTranslations } from "next-intl";

import type { RecipeTab, RecipeTabKey, RecipeTabSection } from "@norish/shared-react/recipes";
import { usePickedTab } from "@norish/shared-react/recipes";

import type { PeekedPanel } from "./use-tab-swipe";
import { useTabSwipe } from "./use-tab-swipe";

type RenderSection = (section: RecipeTabSection) => ReactNode;

/** Where the switch sticks: at the phone's safe area, or where the desktop ingredients do. The page
 * colour above it covers what scrolls past, only while it is stuck. */
const SWITCH_TOP = {
  phone: "[--switch-top:calc(env(safe-area-inset-top)+0.5rem)]",
  app: "[--switch-top:6rem]",
  shared: "[--switch-top:1rem]",
};
/** A scroll position is rounded, so a stuck switch can be this far from its place. */
const STUCK_TOLERANCE = 0.5;

/** The recipe's tabs, which a touch swipe also switches. One tab draws no switch; panels stay
 * mounted, so a ticked row or a done step outlives a switch. */
export function RecipeTabs({
  tabs,
  renderSection,
  page = "phone",
}: {
  tabs: RecipeTab[];
  renderSection: RenderSection;
  page?: keyof typeof SWITCH_TOP;
}) {
  const t = useTranslations("recipes.detail");
  const [selected, setPicked] = usePickedTab(tabs);
  const rootRef = useRef<HTMLDivElement>(null);
  const switchRef = useRef<HTMLDivElement>(null);
  const panelsRef = useRef<HTMLDivElement>(null);
  const { scrollY } = useScroll();

  const switchTop = () => parseFloat(getComputedStyle(switchRef.current!).top) || 0;
  const scrolledPast = () => switchTop() - rootRef.current!.getBoundingClientRect().top;
  const isStuck = () => scrolledPast() >= -STUCK_TOLERANCE;

  // A stuck switch takes the reserve, and it goes once the page can lose it without moving.
  const releaseReserve = () => {
    const filled = panelsRef.current!.getBoundingClientRect().bottom >= window.innerHeight;

    if (filled || window.scrollY <= 0) rootRef.current!.style.minHeight = "";
  };

  useMotionValueEvent(scrollY, "change", () => {
    if (!switchRef.current) return;
    switchRef.current.toggleAttribute("data-stuck", isStuck());
    releaseReserve();
  });

  const scrollToRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (!selected) return;
    if (scrollToRef.current !== null) {
      window.scrollTo({ top: scrollToRef.current, behavior: "instant" });
      scrollToRef.current = null;
    }
    releaseReserve();
  }, [selected]);

  // Switching while stuck starts the new tab right under the switch, however short it is: the page
  // keeps just enough height for that.
  const select = (key: RecipeTabKey) => {
    if (key === selected) return;
    if (isStuck()) {
      rootRef.current!.style.minHeight = `calc(100lvh - ${switchTop()}px)`;
      scrollToRef.current = window.scrollY - scrolledPast();
    }
    setPicked(key);
  };
  const { x, peek, handlers } = useTabSwipe({
    keys: tabs.map((tab) => tab.key),
    selected,
    select,
    scrolledPast,
  });

  if (!selected) return null;

  return (
    <Tabs
      ref={rootRef}
      className="w-full gap-3"
      selectedKey={selected}
      onSelectionChange={(key) => select(key as RecipeTabKey)}
    >
      <div
        ref={switchRef}
        className={`bg-background before:bg-background sticky top-(--switch-top) z-20 -mx-4 px-4 before:absolute before:inset-x-0 before:bottom-full before:hidden before:h-(--switch-top) data-stuck:before:block ${SWITCH_TOP[page]}`}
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
      <div
        ref={panelsRef}
        className="-mx-4 touch-pan-y touch-pinch-zoom overflow-x-clip px-4"
        {...handlers}
      >
        <motion.div className="relative" style={{ x }}>
          {tabs.map(({ key, sections }) => (
            <Tabs.Panel
              key={key}
              shouldForceMount
              className="flex flex-col gap-4 p-0 data-[inert]:hidden"
              id={key}
              style={peek?.key === key ? peekStyle(peek) : undefined}
            >
              {sections.map((section) => (
                <Fragment key={section.name}>{renderSection(section)}</Fragment>
              ))}
            </Tabs.Panel>
          ))}
        </motion.div>
      </div>
    </Tabs>
  );
}

const peekStyle = ({ top, offset }: PeekedPanel): CSSProperties => ({
  display: "flex",
  position: "absolute",
  insetInline: 0,
  top,
  transform: `translateX(${offset}px)`,
});

/** Where the desktop ingredients stick: under the app's navbar, or at a shared page's top. */
const STICKY = {
  app: "sticky top-24 max-h-[calc(100dvh-7rem)]",
  shared: "sticky top-4 max-h-[calc(100dvh-2rem)]",
};

/** The desktop's two equal columns: the header and the sticky ingredients, then the photo and the
 * other tabs. */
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
  const ingredients = tabs.find((tab) => tab.key === "ingredients")?.sections[0];

  return (
    <div className="grid gap-6 md:grid-cols-2" data-testid="recipe-columns">
      <div className="flex min-w-0 flex-col gap-6">
        {header}
        {ingredients && (
          <div className={`flex flex-col ${STICKY[page]}`}>{renderSection(ingredients)}</div>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        {media}
        <RecipeTabs
          page={page}
          renderSection={renderSection}
          tabs={tabs.filter((tab) => tab.key !== "ingredients")}
        />
      </div>
    </div>
  );
}
