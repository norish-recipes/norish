"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { ChipButton } from "@/components/shared/chip-button";
import { Filters } from "@/features/library/components/filters";
import { useSearchCompletions } from "@/features/library/hooks/use-search-completions";
import { MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/16/solid";
import { Input, Kbd } from "@heroui/react";
import { useLocale, useTranslations } from "next-intl";
import { useDebounceValue } from "usehooks-ts";

import { getLocaleDirection } from "@norish/i18n/config";
import { useImportRecipe, useLibraryFilters } from "@norish/shared-react/recipes";
import { isUrl } from "@norish/shared/lib/helpers";

// Direction of the first letter: Hebrew, Arabic and their presentation forms run right to left.
const startsRtl = (text: string) =>
  /^[^\p{L}]*[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/u.test(text);

/** The Library's search; a pasted link imports a recipe, and `canAdd` false says only Search. With
 * `completions`, ghost text the forward arrow accepts and buttons under the field that fill it. */
export default function SearchInput({
  canAdd = true,
  completions = false,
}: {
  canAdd?: boolean;
  completions?: boolean;
}) {
  const t = useTranslations("recipes.dashboard");
  const rawInput = useLibraryFilters((state) => state.filters.rawInput);
  const hasTags = useLibraryFilters((state) => state.filters.searchTags.length > 0);
  const setFilters = useLibraryFilters((state) => state.setFilters);
  const { importRecipe } = useImportRecipe();
  const [inputValue, setInputValue] = useState(rawInput);
  const [debouncedValue] = useDebounceValue(inputValue, 300);
  const [syncedRawInput, setSyncedRawInput] = useState(rawInput);
  const [focused, setFocused] = useState(false);
  const [caretAtEnd, setCaretAtEnd] = useState(true);
  const [composing, setComposing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const rtl = getLocaleDirection(useLocale()) === "rtl";
  const completed = useSearchCompletions(inputValue, completions);
  const offered = composing ? [] : completed.offered;
  // Text running against the field's direction would put its ghost on the wrong side: none.
  const ghost =
    focused && caretAtEnd && !composing && startsRtl(inputValue) === rtl ? completed.ghost : null;
  // The ghost fill always starts with the text as typed (the match rule's promise).
  const ghostSuffix = ghost ? ghost.fill.slice(inputValue.length) : "";
  // Laid out from the field's start, the ghost shows only while the text and it fit unscrolled.
  const ghostFits = () => {
    const overlay = ghostRef.current;

    return overlay !== null && overlay.scrollWidth <= overlay.clientWidth;
  };

  useLayoutEffect(() => {
    if (ghostRef.current) ghostRef.current.style.visibility = ghostFits() ? "" : "hidden";
  });

  const trackCaret = (input: HTMLInputElement) =>
    setCaretAtEnd(
      input.selectionStart === input.value.length && input.selectionEnd === input.value.length
    );

  // Sync external filter changes to input (e.g., from clear button elsewhere).
  // Only a change to the filter from elsewhere syncs in; typing must not.
  if (rawInput !== syncedRawInput) {
    setSyncedRawInput(rawInput);

    if (rawInput !== inputValue.trim()) {
      setInputValue(rawInput);
    }
  }

  // Sync debounced value to filters, but never echo back a value the filter
  // already holds (such as one just synced in from elsewhere)
  const applyDebouncedValue = useEffectEvent((value: string) => {
    // Don't trigger if it's a URL (handled immediately in handleChange)
    if (value !== rawInput && !isUrl(value)) {
      setFilters({ rawInput: value });
    }
  });

  useEffect(() => {
    applyDebouncedValue(debouncedValue.trim());
  }, [debouncedValue]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value;
    const trimmedValue = rawValue.trim();

    // Handle URL imports immediately (no debounce)
    if (isUrl(trimmedValue)) {
      setInputValue("");
      setFilters({ rawInput: "" });
      importRecipe(trimmedValue);
    } else {
      // Regular text - just update input, debounce handles filter sync
      setInputValue(rawValue);
      trackCaret(e.target);
    }
  };

  // The forward arrow (← right to left) takes the shown ghost; Tab and Enter keep their meaning.
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const accept = rtl ? "ArrowLeft" : "ArrowRight";

    if (e.key !== accept || e.shiftKey || e.nativeEvent.isComposing || !ghost || !ghostFits()) {
      return;
    }

    e.preventDefault();
    setInputValue(ghost.fill);
  };

  const fill = (text: string) => {
    setInputValue(text);
    inputRef.current?.focus();
  };

  const hasFilters = rawInput.trim().length > 0 || hasTags;

  return (
    <div className="flex w-full items-start gap-2">
      {/* Clear comes after the Completions, so Tab from the field reaches them first. */}
      <div className="relative flex min-w-0 flex-1 flex-col gap-2">
        <div className="relative">
          <MagnifyingGlassIcon
            className={`pointer-events-none absolute top-1/2 left-4 z-10 h-5 w-5 -translate-y-1/2 ${
              hasFilters ? "text-accent animate-pulse" : "text-muted"
            }`}
          />
          <Input
            fullWidth
            className="bg-field shadow-field focus-visible:border-accent/60 focus-visible:ring-accent/20 h-12 rounded-full border border-transparent px-11 text-[15px] transition-colors outline-none focus-visible:ring-2"
            id="search-input"
            placeholder={t(canAdd ? "searchPlaceholder" : "searchRecipesPlaceholder")}
            style={{
              fontSize: "16px",
              paddingLeft: "2.75rem",
              paddingRight: inputValue.length > 0 ? "2.75rem" : "1rem",
            }}
            ref={inputRef}
            value={inputValue}
            variant="primary"
            onBlur={() => setFocused(false)}
            onChange={handleChange}
            onCompositionEnd={() => setComposing(false)}
            onCompositionStart={() => setComposing(true)}
            onFocus={() => setFocused(true)}
            onKeyDown={handleKeyDown}
            onSelect={(e) => trackCaret(e.currentTarget)}
          />
          {ghostSuffix && (
            <div
              ref={ghostRef}
              aria-hidden
              className="pointer-events-none absolute inset-x-[calc(2.75rem+1px)] inset-y-0 flex items-center overflow-hidden text-base whitespace-pre"
              data-testid="search-ghost"
            >
              <span className="invisible">{inputValue}</span>
              <span className="text-muted">{ghostSuffix}</span>
              <Kbd className="ms-2 shrink-0">
                <Kbd.Abbr keyValue={rtl ? "left" : "right"} />
              </Kbd>
            </div>
          )}
        </div>
        {offered.length > 0 && (
          <div aria-label={t("completions")} className="flex flex-wrap gap-2 px-1" role="group">
            {offered.map((completion) => (
              <ChipButton
                key={completion.fill}
                aria-label={t("fillCompletion", { text: completion.fill })}
                className="chip--on-ground border-border hover:border-accent cursor-pointer rounded-full border"
                size="lg"
                variant="secondary"
                onClick={() => fill(completion.fill)}
                onMouseDown={(e) => e.preventDefault()}
              >
                {completion.fill}
              </ChipButton>
            ))}
          </div>
        )}
        {inputValue.length > 0 && (
          <button
            aria-label={t("clearSearch")}
            className="text-muted hover:bg-surface-secondary hover:text-foreground absolute top-2 right-2 z-10 flex h-8 w-8 items-center justify-center rounded-full transition-colors"
            type="button"
            onClick={() => {
              setInputValue("");
              setFilters({ rawInput: "" });
            }}
            onMouseDown={(e) => e.preventDefault()}
          >
            <XMarkIcon className="h-4 w-4" />
          </button>
        )}
      </div>
      <Filters />
    </div>
  );
}
