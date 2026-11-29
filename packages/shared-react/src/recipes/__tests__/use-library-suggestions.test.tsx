import { QueryClient } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTestWrapper } from "@norish/shared-react/platform/testing";
import { MAX_FILTER_INGREDIENTS, SUGGEST_TEXT_MAX } from "@norish/shared/contracts/zod";

import { resetTRPCFake, serveTRPC } from "../../trpc/testing";
import { suggestionsExcept, useLibrarySuggestions } from "../use-library-suggestions";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

const run = (text: string) => {
  const asked: unknown[] = [];

  serveTRPC((_, input) => {
    asked.push(input);

    return Promise.resolve({ ingredients: [], tags: [], categories: [] });
  });

  const { result } = renderHook(() => useLibrarySuggestions(text), {
    wrapper: createTestWrapper(new QueryClient()),
  });

  return { result, asked };
};

describe("useLibrarySuggestions", () => {
  beforeEach(() => resetTRPCFake());

  it("reads the text, up to the longest the server takes", async () => {
    const { result, asked } = run("a".repeat(SUGGEST_TEXT_MAX));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(asked).toHaveLength(1);
  });

  it("asks nothing for a longer text, and is not loading", async () => {
    const { result, asked } = run("a".repeat(SUGGEST_TEXT_MAX + 1));

    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(asked).toHaveLength(0);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.isError).toBe(false);
  });
});

describe("what the suggestions leave out", () => {
  beforeEach(() => resetTRPCFake());

  it("leaves a chip applied since out of the rows held while its read is on its way", async () => {
    let answered = false;

    serveTRPC(() => {
      if (answered) return new Promise(() => {});
      answered = true;

      return Promise.resolve({
        ingredients: [
          { id: "chicken", name: "chicken", localeNames: {} },
          { id: "chickpea", name: "chickpea", localeNames: {} },
        ],
        tags: ["chicken", "Chicken curry"],
        categories: ["Chicken dinner", "Dessert"],
      });
    });
    const { result, rerender } = renderHook(
      (applied: Parameters<typeof useLibrarySuggestions>[2]) =>
        useLibrarySuggestions("chick", true, applied),
      {
        wrapper: createTestWrapper(new QueryClient()),
        initialProps: { ingredients: [], searchTags: [], categories: [] },
      }
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    rerender({ ingredients: ["chicken"], searchTags: ["Chicken"], categories: ["chicken DINNER"] });

    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.data).toEqual({
      ingredients: [{ id: "chickpea", name: "chickpea", localeNames: {} }],
      tags: ["Chicken curry"],
      categories: ["Dessert"],
    });
  });

  it("names the applied Ingredients and Tags, so the server caps what is left", () => {
    expect(suggestionsExcept({ ingredients: ["chicken"], searchTags: ["Soup"] })).toEqual({
      exceptIngredientIds: ["chicken"],
      exceptTags: ["Soup"],
    });
  });

  it("stays within what the server takes; the rows still drop the rest", () => {
    const tags = Array.from({ length: MAX_FILTER_INGREDIENTS + 5 }, (_, i) => `tag ${i}`);
    const except = suggestionsExcept({
      ingredients: [],
      searchTags: ["a".repeat(SUGGEST_TEXT_MAX + 1), ...tags],
    });

    expect(except.exceptTags).toEqual(tags.slice(0, MAX_FILTER_INGREDIENTS));
  });
});
