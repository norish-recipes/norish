"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ChipButton } from "@/components/shared/chip-button";
import { Filters } from "@/features/library/components/filters";
import { useSearchCompletions } from "@/features/library/hooks/use-search-completions";
import { MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/16/solid";
import { Input, Kbd } from "@heroui/react";
import { useTranslations } from "next-intl";
import { useDebounceValue } from "usehooks-ts";

import { useImportRecipe, useLibraryFilters } from "@norish/shared-react/recipes";
import { isUrl } from "@norish/shared/lib/helpers";

/** The Library's search; a pasted link imports a recipe. Where nothing may be added (`canAdd`
 * false: a cookbook the reader may not edit) it says only Search. With `completions`, it offers
 * Completions: ghost text that → accepts, and buttons under the field that fill it. */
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
  const inputRef = useRef<HTMLInputElement>(null);
  const { offered, ghost } = useSearchCompletions(inputValue, completions);
  // The ghost fill always starts with the text as typed (the match rule's promise).
  const ghostSuffix = focused && ghost ? ghost.fill.slice(inputValue.length) : "";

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
    }
  };

  // → at the end of the text takes the ghost text; Tab and Enter keep their usual meaning.
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const atEnd =
      input.selectionStart === input.value.length && input.selectionEnd === input.value.length;

    if (e.key === "ArrowRight" && ghost && atEnd && !e.shiftKey) {
      e.preventDefault();
      setInputValue(ghost.fill);
    }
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
            onFocus={() => setFocused(true)}
            onKeyDown={handleKeyDown}
          />
          {ghostSuffix && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 right-11 left-[calc(2.75rem+1px)] flex items-center overflow-hidden text-base whitespace-pre"
              data-testid="search-ghost"
            >
              <span className="invisible">{inputValue}</span>
              <span className="text-muted">{ghostSuffix}</span>
              <Kbd className="ml-2 shrink-0">
                <Kbd.Abbr keyValue="right" />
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
