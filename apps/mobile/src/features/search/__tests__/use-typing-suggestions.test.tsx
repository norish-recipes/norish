// @vitest-environment jsdom
/** A text longer than the server takes shows the Search for row and recipes, never a Narrow-to skeleton. */
import { QueryClient } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { createTestWrapper } from "@norish/shared-react/platform/testing";
import { SUGGEST_TEXT_MAX } from "@norish/shared/contracts/zod";

import { useTypingSuggestions } from "../hooks/use-typing-suggestions";

const asked = vi.hoisted(() => [] as unknown[]);
const connectivity = vi.hoisted(() => ({ isOffline: false }));
const settledText = vi.hoisted(() => ({ value: null as string | null }));

vi.mock("@norish/shared-react/offline/react", () => ({ useConnectivity: () => connectivity }));

vi.mock("@norish/shared-react/trpc", () => ({
  useTRPC: () => ({
    library: {
      suggest: {
        queryOptions: (input: unknown) => ({
          queryKey: ["suggest", input],
          queryFn: () => {
            asked.push(input);

            return Promise.resolve({});
          },
        }),
      },
    },
  }),
}));
vi.mock("../hooks/use-search-filters", () => ({
  useSearchFilters: () => ({ ingredients: [], searchTags: [] }),
}));
vi.mock("@norish/shared-react/recipes", async () => ({
  ...(await vi.importActual<object>("@norish/shared-react/recipes")),
  useLibraryList: () => ({ isLoading: false, recipes: [{ id: "r1" }] }),
}));
vi.mock("@norish/shared-react/settled-text", () => ({
  useSettledText: (text: string) => settledText.value ?? text,
}));

describe("useTypingSuggestions", () => {
  it("asks nothing for a text over the cap and is not loading", () => {
    const { result } = renderHook(
      () => useTypingSuggestions("a".repeat(SUGGEST_TEXT_MAX + 1), true),
      {
        wrapper: createTestWrapper(new QueryClient()),
      }
    );

    expect(asked).toHaveLength(0);
    expect(result.current.loading).toBe(false);
    expect(result.current.narrow).toBeUndefined();
  });

  it("suggests nothing Offline, not even a skeleton while typing ahead", () => {
    asked.length = 0;
    connectivity.isOffline = true;
    const { result } = renderHook(() => useTypingSuggestions("soup", true), {
      wrapper: createTestWrapper(new QueryClient()),
    });

    expect(asked).toHaveLength(0);
    expect(result.current.loading).toBe(false);
    expect(result.current.recipes).toEqual([]);
    expect(result.current.narrow).toBeUndefined();
  });

  it("keeps the last suggestions, without loading, while the text is typed ahead of them", async () => {
    connectivity.isOffline = false;
    settledText.value = "sou";
    const { result } = renderHook(() => useTypingSuggestions("soup", true), {
      wrapper: createTestWrapper(new QueryClient()),
    });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.recipes).toEqual([{ id: "r1" }]);
  });

  it("loads until the first ask has been made", () => {
    connectivity.isOffline = false;
    settledText.value = "";
    const { result } = renderHook(() => useTypingSuggestions("soup", true), {
      wrapper: createTestWrapper(new QueryClient()),
    });

    expect(result.current.loading).toBe(true);
    settledText.value = null;
  });
});
