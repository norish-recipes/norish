import SearchInput from "@/features/library/components/header/search-input";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LibraryFiltersProvider, useLibraryFilters } from "@norish/shared-react/recipes";
import { DEFAULT_PERSISTED_RECIPE_FILTERS } from "@norish/shared/contracts/filter-contract";

const reads = vi.hoisted(() => ({
  titles: [] as string[],
  names: { ingredients: [], tags: [] as string[], categories: [] as string[] },
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: { text: string }) =>
    values ? `${key} ${values.text}` : key,
  useLocale: () => "en",
}));

vi.mock("@/features/library/components/filters", () => ({ Filters: () => null }));

vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/recipes")>()),
  useImportRecipe: () => ({ importRecipe: vi.fn() }),
  useLibraryList: () => ({ recipes: reads.titles.map((name) => ({ name })) }),
  useLibrarySuggestions: () => ({ data: reads.names }),
}));

function Tags() {
  const filters = useLibraryFilters((state) => state.filters);

  return (
    <output data-testid="filters">{`${filters.rawInput}|${filters.searchTags.join()}`}</output>
  );
}

function renderSearch() {
  render(
    <LibraryFiltersProvider initial={DEFAULT_PERSISTED_RECIPE_FILTERS}>
      <SearchInput completions />
      <Tags />
    </LibraryFiltersProvider>
  );

  return screen.getByRole("textbox");
}

describe("Library search Completions", () => {
  beforeEach(() => {
    reads.titles = ["Chicken tikka masala"];
    reads.names = { ingredients: [], tags: [], categories: [] };
  });

  it("shows the ghost text, hidden from screen readers, and → at the end accepts it", async () => {
    const user = userEvent.setup();
    const field = renderSearch();

    await user.type(field, "tik");
    const ghost = screen.getByTestId("search-ghost");

    expect(ghost).toHaveAttribute("aria-hidden", "true");
    expect(ghost).toHaveTextContent("ka masala");

    await user.keyboard("{ArrowRight}");
    expect(field).toHaveValue("tikka masala");
  });

  it("leaves → alone when the caret is not at the end", async () => {
    const user = userEvent.setup();
    const field = renderSearch();

    await user.type(field, "tik{ArrowLeft}{ArrowRight}");
    expect(field).toHaveValue("tik");
  });

  it("Tab moves focus to the Completions and Enter keeps the typed text", async () => {
    const user = userEvent.setup();
    const field = renderSearch();

    await user.type(field, "tik{Enter}");
    expect(field).toHaveValue("tik");

    await user.tab();
    expect(screen.getByRole("button", { name: "fillCompletion tikka masala" })).toHaveFocus();
    expect(field).toHaveValue("tik");
  });

  it("a Completion fills the text, returns focus and searches as if typed; a tag stays text", async () => {
    reads.titles = [];
    reads.names = { ingredients: [], tags: ["Tikka"], categories: [] };
    const user = userEvent.setup();
    const field = renderSearch();

    await user.type(field, "tik");
    await user.click(screen.getByRole("button", { name: "fillCompletion tikka" }));

    expect(field).toHaveValue("tikka");
    expect(field).toHaveFocus();
    await waitFor(() => expect(screen.getByTestId("filters")).toHaveTextContent("tikka|"));
  });

  it("shows a Completion only while it matches the text in the field", async () => {
    const user = userEvent.setup();
    const field = renderSearch();

    await user.type(field, "tik");
    expect(screen.getByRole("group", { name: "completions" })).toBeInTheDocument();

    // The reads still answer for "tik"; the field now says something else.
    await user.type(field, "o");
    expect(screen.queryByRole("group", { name: "completions" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("search-ghost")).not.toBeInTheDocument();
  });
});
