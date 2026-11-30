"use client";

import type { RefObject } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChipButton } from "@/components/shared/chip-button";
import { ArrowLeftIcon, ArrowRightIcon } from "@heroicons/react/16/solid";
import { useLocale, useTranslations } from "next-intl";

import type { Completion, Completions } from "@norish/shared/lib/completions";
import { getLocaleDirection } from "@norish/i18n/config";

// Direction of the first letter: Hebrew, Arabic and their presentation forms run right to left.
const startsRtl = (text: string) =>
  /^[^\p{L}]*[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/u.test(text);

/**
 * A text field's Completions: ghost text the forward arrow (← right to left) accepts, shown only
 * where that key takes it, and the buttons that fill the field. Tab and Enter keep their meaning.
 */
export function useCompletionField({
  value,
  completions,
  onValueChange,
  inputRef,
}: {
  value: string;
  completions: Completions;
  onValueChange: (value: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const [focused, setFocused] = useState(false);
  const [caretAtEnd, setCaretAtEnd] = useState(true);
  const [composing, setComposing] = useState(false);
  const ghostRef = useRef<HTMLDivElement>(null);
  const rtl = getLocaleDirection(useLocale()) === "rtl";
  const offered = composing ? [] : completions.offered;
  // Text running against the field's direction would put its ghost on the wrong side: none.
  const ghost =
    focused && caretAtEnd && !composing && startsRtl(value) === rtl ? completions.ghost : null;
  // The ghost fill always starts with the text as typed (the match rule's promise).
  const suffix = ghost ? ghost.fill.slice(value.length) : "";
  // Laid out from the field's start, the ghost shows only while the text and it fit unscrolled.
  const ghostFits = () => {
    const overlay = ghostRef.current;

    return overlay !== null && overlay.scrollWidth <= overlay.clientWidth;
  };

  // The overlay takes the field's font and text inset, so its invisible copy lines up with the text.
  useLayoutEffect(() => {
    const overlay = ghostRef.current;
    const input = inputRef.current;

    if (!overlay || !input) return;
    const style = getComputedStyle(input);

    overlay.style.font = style.font;
    overlay.style.letterSpacing = style.letterSpacing;
    overlay.style.paddingLeft = `calc(${style.paddingLeft} + ${style.borderLeftWidth})`;
    overlay.style.paddingRight = `calc(${style.paddingRight} + ${style.borderRightWidth})`;
    overlay.style.visibility = ghostFits() ? "" : "hidden";
  });

  // The key checks the fit live; a resize re-renders so the shown ghost agrees with it.
  const [, setSize] = useState(0);

  useEffect(() => {
    const input = inputRef.current;

    if (!input) return;
    const observer = new ResizeObserver(() => setSize((n) => n + 1));

    observer.observe(input);

    return () => observer.disconnect();
  }, [inputRef]);

  const trackCaret = (input: HTMLInputElement) =>
    setCaretAtEnd(
      input.selectionStart === input.value.length && input.selectionEnd === input.value.length
    );

  const fill = (text: string) => {
    onValueChange(text);
    inputRef.current?.focus();
  };
  const accept = () => ghost && fill(ghost.fill);

  return {
    inputProps: {
      onBlur: () => setFocused(false),
      onFocus: () => setFocused(true),
      onCompositionStart: () => setComposing(true),
      onCompositionEnd: () => setComposing(false),
      onSelect: (e: React.SyntheticEvent<HTMLInputElement>) => trackCaret(e.currentTarget),
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
        onValueChange(e.target.value);
        trackCaret(e.target);
      },
      onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
        const accept = rtl ? "ArrowLeft" : "ArrowRight";

        if (
          e.key !== accept ||
          e.shiftKey ||
          e.altKey ||
          e.ctrlKey ||
          e.metaKey ||
          e.nativeEvent.isComposing ||
          !ghost ||
          !ghostFits()
        ) {
          return;
        }

        e.preventDefault();
        onValueChange(ghost.fill);
      },
    },
    ghostRef,
    ghost: { typed: value, suffix, rtl },
    offered,
    fill,
    accept,
  };
}

type Field = ReturnType<typeof useCompletionField>;

/** The ghost text over its field, hidden from screen readers (the buttons offer the same fill), and
 * its arrow, which a tap or click accepts as the key does; render it beside the input. */
export function GhostText({
  field: { ghost, ghostRef, accept },
  testId,
}: {
  field: Pick<Field, "ghost" | "ghostRef" | "accept">;
  testId?: string;
}) {
  if (!ghost.suffix) return null;

  return (
    <div
      ref={ghostRef}
      aria-hidden
      className="pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre"
      data-testid={testId}
    >
      <span className="invisible">{ghost.typed}</span>
      <span className="text-muted">{ghost.suffix}</span>
      <button
        className="bg-accent-soft text-accent hover:bg-accent hover:text-accent-foreground pointer-events-auto ms-2 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors"
        data-testid={testId && `${testId}-accept`}
        tabIndex={-1}
        type="button"
        onClick={accept}
        onMouseDown={(e) => e.preventDefault()}
      >
        {ghost.rtl ? <ArrowLeftIcon className="h-4 w-4" /> : <ArrowRightIcon className="h-4 w-4" />}
      </button>
    </div>
  );
}

/** The Completions as buttons in tab order, each labelled with its whole fill, in one row that scrolls. */
export function CompletionButtons({
  field,
  shows,
  className,
}: {
  field: Pick<Field, "offered" | "fill">;
  /** What a button reads: the whole fill, or the name it fills. */
  shows: keyof Completion;
  className?: string;
}) {
  const t = useTranslations("common.completions");

  if (field.offered.length === 0) return null;

  return (
    <div
      aria-label={t("label")}
      className={`scrollbar-hide flex gap-2 overflow-x-auto ${className ?? ""}`}
      role="group"
    >
      {field.offered.map((completion) => (
        <ChipButton
          key={completion.fill}
          aria-label={t("fill", { text: completion.fill })}
          className="hover:bg-accent hover:text-accent-foreground shrink-0 cursor-pointer rounded-full transition-colors"
          color="accent"
          size="lg"
          variant="soft"
          onClick={() => field.fill(completion.fill)}
          onMouseDown={(e) => e.preventDefault()}
        >
          {completion[shows]}
        </ChipButton>
      ))}
    </div>
  );
}
