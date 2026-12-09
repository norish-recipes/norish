"use client";

import type {
  CollisionDetection,
  DragEndEvent,
  DragOverEvent,
  UniqueIdentifier,
} from "@dnd-kit/core";
import type { CSSProperties } from "react";
import { useId } from "react";
import { PanelPortal } from "@/components/Panel/Panel";
import { InfoHint } from "@/components/shared/info-hint";
import UiSwitch from "@/components/shared/ui-switch";
import {
  closestCorners,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Bars3Icon } from "@heroicons/react/16/solid";
import { useTranslations } from "next-intl";
import { twMerge } from "tailwind-merge";

import type { RecipeSection } from "@norish/shared/contracts/zod/device-preferences";
import { RECIPE_SECTIONS } from "@norish/shared/contracts/zod/device-preferences";

const COLUMN_PREFIX = "column-";

const asSection = (id: UniqueIdentifier): RecipeSection | undefined =>
  RECIPE_SECTIONS.find((section) => section === id);

type ArrangeColumnsProps = {
  columns: readonly (readonly RecipeSection[])[];
  hiddenItems: readonly string[];
  /** The pinned pieces that head each column, which are never moved. */
  pinned: readonly string[];
  onMove: (section: RecipeSection, column: number, index: number) => void;
  onShow: (section: RecipeSection, shown: boolean) => void;
};

/** The sections in one list per column, dragged by their handles within and between columns. */
export function ArrangeColumns({
  columns,
  hiddenItems,
  pinned,
  onMove,
  onShow,
}: ArrangeColumnsProps) {
  const dndId = useId();
  const sensors = useSensors(
    // A few pixels before a drag starts, so a press on the switch stays a press.
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const columnOf = (id: UniqueIdentifier) =>
    String(id).startsWith(COLUMN_PREFIX)
      ? Number(String(id).slice(COLUMN_PREFIX.length))
      : columns.findIndex((column) => column.some((name) => name === id));

  // A column is a drop target only while it is empty; otherwise its rows are.
  const collisionDetection: CollisionDetection = (args) =>
    closestCorners({
      ...args,
      droppableContainers: args.droppableContainers.filter(
        ({ id }) => !String(id).startsWith(COLUMN_PREFIX) || columns[columnOf(id)]?.length === 0
      ),
    });

  const handleDragOver = ({ active, over }: DragOverEvent) => {
    const section = asSection(active.id);

    if (!over || !section) return;
    const to = columnOf(over.id);

    if (to < 0 || to === columnOf(active.id)) return;
    const target = columns[to] ?? [];
    const overIndex = target.findIndex((name) => name === over.id);
    const translated = active.rect.current.translated;
    const below = translated && translated.top > over.rect.top + over.rect.height / 2;

    onMove(section, to, overIndex < 0 ? target.length : overIndex + (below ? 1 : 0));
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    const section = asSection(active.id);

    if (!over || !section || active.id === over.id) return;
    const column = columnOf(active.id);

    if (column !== columnOf(over.id)) return;
    const index = columns[column]?.findIndex((name) => name === over.id) ?? -1;

    if (index >= 0) onMove(section, column, index);
  };

  return (
    <DndContext
      collisionDetection={collisionDetection}
      id={dndId}
      sensors={sensors}
      onDragEnd={handleDragEnd}
      onDragOver={handleDragOver}
    >
      <div
        className={twMerge("grid gap-3", columns.length > 1 ? "grid-cols-2" : "grid-cols-1")}
        data-testid="arrange-columns"
      >
        {columns.map((sections, index) => (
          <ArrangeColumn
            key={index === 0 ? "left" : "right"}
            hiddenItems={hiddenItems}
            index={index}
            pinned={columns.length > 1 ? pinned[index] : undefined}
            sections={sections}
            onShow={onShow}
          />
        ))}
      </div>
    </DndContext>
  );
}

function ArrangeColumn({
  index,
  sections,
  hiddenItems,
  pinned,
  onShow,
}: {
  index: number;
  sections: readonly RecipeSection[];
  hiddenItems: readonly string[];
  pinned: string | undefined;
  onShow: (section: RecipeSection, shown: boolean) => void;
}) {
  const t = useTranslations("recipes.arrange");
  const { setNodeRef } = useDroppable({ id: `${COLUMN_PREFIX}${index}` });

  return (
    <section aria-label={t(index === 0 ? "leftColumn" : "rightColumn")} className="min-w-0">
      {pinned && (
        <p className="text-muted bg-default/40 mb-2 rounded-xl px-3 py-2.5 text-sm">{pinned}</p>
      )}
      <SortableContext items={[...sections]} strategy={verticalListSortingStrategy}>
        <ul
          ref={setNodeRef}
          className={twMerge(
            "flex min-h-12 flex-col gap-2",
            sections.length === 0 && "border-border rounded-xl border border-dashed"
          )}
          data-testid="arrange-column"
        >
          {sections.map((section) => (
            <ArrangeRow
              key={section}
              hidden={hiddenItems.includes(section)}
              section={section}
              onShow={(shown) => onShow(section, shown)}
            />
          ))}
        </ul>
      </SortableContext>
    </section>
  );
}

function ArrangeRow({
  section,
  hidden,
  onShow,
}: {
  section: RecipeSection;
  hidden: boolean;
  onShow: (shown: boolean) => void;
}) {
  const t = useTranslations("recipes.arrange");
  const name = t(`sections.${section}`);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: section,
  });
  const style: CSSProperties = { transform: CSS.Transform.toString(transform), transition };

  return (
    <li
      ref={setNodeRef}
      className={twMerge(
        "bg-default flex items-center gap-1.5 rounded-xl py-2 ps-1.5 pe-2",
        isDragging && "relative z-10 shadow-lg"
      )}
      data-section={section}
      data-testid="arrange-row"
      style={style}
    >
      <button
        aria-label={t("drag", { name })}
        className={twMerge(
          "text-muted shrink-0 cursor-grab touch-none rounded-md p-1.5 active:cursor-grabbing",
          hidden && "opacity-60"
        )}
        type="button"
        {...attributes}
        {...listeners}
      >
        <Bars3Icon className="size-4" />
      </button>
      <span className={twMerge("min-w-0 flex-1 truncate text-sm", hidden && "opacity-60")}>
        {name}
      </span>
      {section === "rating" && (
        <PanelPortal>
          <InfoHint label={t("ratingHintLabel")}>{t("ratingHint")}</InfoHint>
        </PanelPortal>
      )}
      <UiSwitch
        aria-label={t("show", { name })}
        isSelected={!hidden}
        size="sm"
        onValueChange={onShow}
      />
    </li>
  );
}
