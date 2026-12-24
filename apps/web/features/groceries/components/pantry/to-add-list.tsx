"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { IngredientIcon } from "@/components/ingredients/ingredient-icon";
import { IconActionButton } from "@/components/shared/action-button";
import { findRowId, lightedBy } from "@/features/groceries/lib/photo-finds";
import { usePantryStockText } from "@/hooks/use-pantry-stock-text";
import { CalendarIcon, QuestionMarkCircleIcon } from "@heroicons/react/16/solid";
import { Button, Spinner } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { ToAddFood, ToAddRow, useGroceryPhotos } from "@norish/shared-react/groceries";
import { boxedFinds, scannedCode } from "@norish/shared-react/groceries";

/** A scanned code's round mark, in the place a food's icon stands. */
function CodeMark({ asking }: { asking: boolean }) {
  return (
    <span className="bg-surface flex size-9 shrink-0 items-center justify-center rounded-full">
      {asking ? (
        <QuestionMarkCircleIcon aria-hidden className="text-warning-ink size-5" />
      ) : (
        <Spinner size="sm" />
      )}
    </span>
  );
}

/** The "to add" list's heading, with `end` across from it, over the card of its rows. */
export function ToAddSection({ end = null, children }: { end?: ReactNode; children: ReactNode }) {
  const t = useTranslations("groceries.pantry");

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-muted text-xs font-semibold tracking-wide uppercase">{t("toAdd")}</h2>
        {end}
      </div>
      <ul className="bg-default divide-border divide-y rounded-2xl">{children}</ul>
    </section>
  );
}

/** The class of a row that joined the list while it shows: green for a moment. */
export function useJustRead(rows: ReadonlyArray<{ key: string }>, markNew: boolean) {
  const [first] = useState(() => new Set(rows.map(({ key }) => key)));

  return (key: string) => (markNew && !first.has(key) ? "just-read" : "");
}

/** The box's own outline behind a lit row, as the tint alone is faint in one theme or the other. */
const LIT_ROW =
  "relative isolate before:border-success before:bg-success/15 before:absolute before:inset-0.5 before:-z-10 before:rounded-2xl before:border-2";

/** A row of a "to add" list: it opens to be corrected, and an X takes it off. An `after` button
 * beside it takes the room the name leaves. */
export function ToAddRowShell({
  name,
  label,
  className,
  after = null,
  find,
  onOpen,
  onRemove,
  children,
  ...marks
}: {
  name: string;
  label: string;
  className: string;
  after?: ReactNode;
  /** The row's find on the photo above: pointing at the row lights it, and so does a first tap. */
  find?: { id: string; lit: boolean; onHover: () => void; onLight: () => void };
  onOpen: () => void;
  onRemove: () => void;
  children: ReactNode;
  "data-pantry-to-add"?: string;
  "data-grocery-to-add"?: string;
}) {
  const t = useTranslations("groceries.pantry");

  return (
    <li
      className={`flex items-center gap-1 pe-2 first:rounded-t-2xl last:rounded-b-2xl ${className} ${
        find ? "scroll-mt-88" : ""
      } ${find?.lit ? LIT_ROW : ""}`}
      data-lit={find?.lit || undefined}
      id={find?.id}
      {...(find && lightedBy(find.onLight, find.onHover))}
      {...marks}
    >
      <button
        aria-label={label}
        className="focus-visible:ring-accent flex min-h-14 min-w-0 flex-auto cursor-[var(--cursor-interactive)] items-center gap-3 rounded-2xl py-2 ps-3 text-start outline-none focus-visible:ring-2"
        type="button"
        // A keyboard's or screen reader's click counts no taps, and opens at once.
        onClick={({ detail }) => (find && !find.lit && detail > 0 ? find.onLight() : onOpen())}
      >
        {children}
      </button>
      {after}
      <IconActionButton
        action="dismiss"
        className="shrink-0"
        label={t("dontAdd", { name })}
        size="sm"
        variant="ghost"
        onPress={onRemove}
      />
    </li>
  );
}

/** The foods waiting for Add, each with its amount and a date chip; a row opens to be corrected. A
 * scanned code still looking up says so, and one asking for its food opens with Choose. `packs` is
 * how many were scanned, `children` the list's own last rows. */
export function ToAddList({
  rows,
  packs,
  markNew = false,
  photos = null,
  iconOf,
  onOpen,
  onRemove,
  children = null,
}: {
  rows: readonly ToAddRow[];
  packs: number;
  /** Rows that come while it shows are green for a moment. */
  markNew?: boolean;
  /** The photos the rows' finds are on, while one is on screen. */
  photos?: Pick<ReturnType<typeof useGroceryPhotos>, "photos" | "shown" | "lit" | "light"> | null;
  /** The Ingredient whose icon a row's food shows. */
  iconOf: (food: ToAddFood) => string | null;
  onOpen: (row: ToAddRow) => void;
  onRemove: (row: ToAddRow) => void;
  children?: ReactNode;
}) {
  const t = useTranslations("groceries.pantry");
  const { toAdd } = usePantryStockText();
  const justRead = useJustRead(rows, markNew);
  const findOf = (key: string) => {
    const photo = photos?.photos.find((one) => boxedFinds(one).some(({ row }) => row === key));

    if (!photos || !photo) return undefined;
    const onLight = () => photos.light(key);

    return {
      id: findRowId(key),
      lit: photos.lit === key,
      onLight,
      // Passing over a row of another photo leaves the one on screen.
      onHover: () => photo.id === photos.shown?.id && onLight(),
    };
  };

  if (rows.length === 0 && children === null) return null;

  return (
    <ToAddSection
      end={
        packs > 0 ? (
          <span className="text-muted text-sm" data-testid="pantry-scanned-packs">
            {t("packs", { count: packs })}
          </span>
        ) : null
      }
    >
      {rows.map((row) => {
        if (row.status !== "food") {
          const { asking, words, code } = scannedCode(row);

          return (
            <li
              key={row.key}
              className="flex min-h-14 items-center gap-2 py-2 ps-3 pe-2"
              data-pantry-to-add-code={row.code}
            >
              <CodeMark asking={asking} />
              <span className="min-w-0 flex-1">
                <span className={`block ${asking ? "font-medium" : "text-muted"}`}>{t(words)}</span>
                <span className="text-muted block text-sm whitespace-nowrap tabular-nums">
                  {code}
                </span>
              </span>
              {asking ? (
                <Button
                  aria-label={t("chooseFood", { code })}
                  className="bg-surface px-3"
                  size="sm"
                  variant="tertiary"
                  onPress={() => onOpen(row)}
                >
                  {t("choose")}
                </Button>
              ) : null}
              <IconActionButton
                action="dismiss"
                className="shrink-0"
                label={t("dontAdd", { name: code })}
                size="sm"
                variant="ghost"
                onPress={() => onRemove(row)}
              />
            </li>
          );
        }
        const { food } = row;
        const { name, amount, chip, label } = toAdd(row);

        return (
          <ToAddRowShell
            key={row.key}
            className={justRead(row.key)}
            data-pantry-to-add={name}
            find={findOf(row.key)}
            label={label}
            name={name}
            onOpen={() => onOpen(row)}
            onRemove={() => onRemove(row)}
          >
            <IngredientIcon placeholder ingredientId={iconOf(food)} />
            <span className="min-w-0 flex-1">
              <span className="block font-medium break-words">{name}</span>
              {amount ? <span className="text-muted block text-sm">{amount}</span> : null}
            </span>
            <span
              className={`flex max-w-1/2 items-center gap-1.5 rounded-2xl px-3 py-1 text-sm ${
                row.expiryDate
                  ? "bg-surface font-medium"
                  : "border-border text-muted border border-dashed"
              }`}
            >
              <CalendarIcon aria-hidden className="size-4 shrink-0" />
              {chip}
            </span>
          </ToAddRowShell>
        );
      })}
      {children}
    </ToAddSection>
  );
}
