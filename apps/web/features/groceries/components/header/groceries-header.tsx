"use client";

import type { GroceriesView } from "@/features/groceries/lib/groceries-view";
import { RollingText } from "@/components/shared/rolling-text";
import { VIEW_HREF } from "@/features/groceries/lib/groceries-view";
import { ArchiveBoxIcon, ClipboardDocumentListIcon } from "@heroicons/react/20/solid";
import { Tabs } from "@heroui/react";
import { AnimatePresence, motion } from "motion/react";
import { useTranslations } from "next-intl";

import { addBasePath } from "@norish/shared/lib/base-path";
import { cssHeaderIcon, cssHeaderTab, cssHeaderTabList } from "@norish/web/config/css-tokens";

import { GroceriesListActions } from "./list-actions";

/** As many slots as the longer title, so no letter is a slot created mid-roll. A plain function:
 * the React Compiler fails on this spread inside the component and skips it. */
function longestTitle(titles: Record<GroceriesView, string>) {
  return Math.max(...Object.values(titles).map((title) => [...title].length));
}

/** How long the views, and what only one of them has, take to come and go. */
export const VIEW_TRANSITION = { duration: 0.2, ease: "easeOut" } as const;

/**
 * The top of Groceries on both of its views: the view's title, and on the
 * right the _List · Pantry_ switch with the list's own controls to its left.
 * The switch is the same segmented toggle the Library and a cookbook use;
 * each view has an address of its own to bookmark and land on, and the switch
 * only rewrites the address, so its indicator slides at once rather than
 * waiting on a navigation.
 *
 * The switch is the row's last item so it never moves under the reader's
 * finger: the list's controls fade out beside it rather than pulling it
 * across. The title rolls to the new view's name the way the Library's
 * heading does, up towards the Pantry and down back to the list.
 */
export function GroceriesHeader({ view }: { view: GroceriesView }) {
  const t = useTranslations("groceries.page");
  const titles: Record<GroceriesView, string> = { list: t("title"), pantry: t("pantry") };
  const slots = longestTitle(titles);

  return (
    <div className="mb-6 flex min-h-10 shrink-0 flex-wrap items-center justify-between gap-3">
      <h1 aria-label={titles[view]} className="truncate text-2xl font-bold">
        <span aria-hidden className="inline-flex items-baseline whitespace-pre">
          <RollingText
            isRising={view === "pantry"}
            keyFrom="left"
            slots={slots}
            value={titles[view]}
          />
        </span>
      </h1>
      <div className="flex shrink-0 items-center gap-2">
        {/* On a phone the gear's room stays in the Pantry too, so both views
            wrap alike and the switch never jumps a row. */}
        <div className="flex justify-end max-sm:min-h-7 max-sm:min-w-7 sm:max-md:min-h-8 sm:max-md:min-w-8">
          <AnimatePresence initial={false}>
            {view === "list" ? (
              <motion.div
                key="list-actions"
                animate={{ opacity: 1 }}
                className="flex items-center gap-2"
                exit={{ opacity: 0 }}
                initial={{ opacity: 0 }}
                transition={VIEW_TRANSITION}
              >
                <GroceriesListActions />
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
        <Tabs
          selectedKey={view}
          onSelectionChange={(key) =>
            window.history.pushState(null, "", addBasePath(VIEW_HREF[key as GroceriesView]))
          }
        >
          <Tabs.ListContainer className="shrink-0">
            <Tabs.List aria-label={t("views")} className={cssHeaderTabList}>
              {(
                [
                  ["list", ClipboardDocumentListIcon],
                  ["pantry", ArchiveBoxIcon],
                ] as const
              ).map(([id, Icon]) => (
                <Tabs.Tab key={id} className={cssHeaderTab} id={id}>
                  {/* Like the Library's grid/list switch: icons alone on a phone, and
                      the words beside them on wider screens. */}
                  <div className="flex items-center gap-1.5" title={t(id)}>
                    <Icon className={cssHeaderIcon} />
                    <span className="sr-only sm:not-sr-only">{t(id)}</span>
                  </div>
                  <Tabs.Indicator />
                </Tabs.Tab>
              ))}
            </Tabs.List>
          </Tabs.ListContainer>
        </Tabs>
      </div>
    </div>
  );
}
