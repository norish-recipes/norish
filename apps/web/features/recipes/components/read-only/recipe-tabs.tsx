"use client";

import type { CSSProperties, ReactNode } from "react";
import { Fragment, useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import { Tabs } from "@heroui/react";
import { motion, useMotionValueEvent, useScroll } from "motion/react";
import { useTranslations } from "next-intl";

import type { RecipeTab, RecipeTabKey, RecipeTabSection } from "@norish/shared-react/recipes";
import { keptTabHeight, usePickedTab } from "@norish/shared-react/recipes";

import type { PeekedPanel } from "./use-tab-swipe";
import { useTabSwipe } from "./use-tab-swipe";

type RenderSection = (section: RecipeTabSection) => ReactNode;

/** How far under the window's top the switch comes back to when a tab is switched from below it: at
 * the phone's safe area, or where the desktop ingredients stick. */
const SWITCH_TOP = {
  phone: "scroll-mt-[calc(env(safe-area-inset-top)+0.5rem)]",
  app: "scroll-mt-24",
  shared: "scroll-mt-4",
};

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
  const windowRef = useRef<HTMLDivElement>(null);
  const { scrollY } = useScroll();

  const measure = () => {
    const { top, bottom } = rootRef.current!.getBoundingClientRect();
    const switchTop = parseFloat(getComputedStyle(switchRef.current!).scrollMarginTop) || 0;

    return { top, bottom, switchTop, past: switchTop - top, scrolled: window.scrollY };
  };
  const scrolledPast = () => measure().past;

  /** What `keptTabHeight` gives for a page at `scrolled`. Left out, `kept` is as on a switch. */
  const heightFor = (
    at: ReturnType<typeof measure>,
    { scrolled, kept }: { scrolled: number; kept?: number }
  ) => {
    const underTabs = document.documentElement.getBoundingClientRect().bottom - at.bottom;

    return keptTabHeight({
      kept,
      scrolled,
      switchAt: at.scrolled - at.past,
      room: windowRef.current!.offsetHeight - at.switchTop - underTabs,
      height: panelsRef.current!.getBoundingClientRect().bottom - at.top,
    });
  };
  const keepHeight = (height: number) => {
    rootRef.current!.style.minHeight = height > 0 ? `${height}px` : "";
  };
  /** Lowers the height kept now to what the page still needs. */
  const lowerKeptHeight = () => {
    const kept = parseFloat(rootRef.current!.style.minHeight);

    if (!(kept > 0)) return;
    const at = measure();

    keepHeight(heightFor(at, { scrolled: at.scrolled, kept }));
  };

  useMotionValueEvent(scrollY, "change", () => {
    if (rootRef.current) lowerKeptHeight();
  });

  const onResize = useEffectEvent(lowerKeptHeight);
  const drawn = selected !== undefined;

  // The selected tab's own height, or the window's.
  useEffect(() => {
    if (!drawn) return;
    const observer = new ResizeObserver(() => onResize());

    observer.observe(panelsRef.current!);
    observer.observe(windowRef.current!);

    return () => observer.disconnect();
  }, [drawn]);

  const scrollToRef = useRef<number | null>(null);

  const onTabDrawn = useEffectEvent(() => {
    const scrolled = scrollToRef.current;

    if (scrolled === null) return lowerKeptHeight();
    scrollToRef.current = null;
    keepHeight(heightFor(measure(), { scrolled }));
    window.scrollTo({ top: scrolled, behavior: "instant" });
  });

  useLayoutEffect(() => {
    if (selected) onTabDrawn();
  }, [selected]);

  // A switch leaves the page where it is, or goes back up to the switch with the new tab at its
  // top. Until that tab is drawn the tabs fill the window, so the page can't slip.
  const select = (key: RecipeTabKey) => {
    if (key === selected) return;
    const { past, scrolled, switchTop } = measure();

    scrollToRef.current = scrolled - Math.max(0, past);
    rootRef.current!.style.minHeight = `calc(100lvh - ${switchTop}px)`;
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
      {/* As tall as the window, also while a phone's browser bars take some of it. */}
      <div ref={windowRef} aria-hidden className="invisible fixed h-lvh" />
      <div ref={switchRef} className={SWITCH_TOP[page]} hidden={tabs.length < 2}>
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
