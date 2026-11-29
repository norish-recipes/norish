import SearchInput from "@/features/library/components/header/search-input";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LibraryFiltersProvider, useLibraryList } from "@norish/shared-react/recipes";
import { DEFAULT_PERSISTED_RECIPE_FILTERS } from "@norish/shared/contracts/filter-contract";

const reads = vi.hoisted(() => ({
  offline: false,
  locale: "en",
  library: [] as string[],
  names: { ingredients: [], tags: [] as string[], categories: [] as string[] },
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: { text: string }) =>
    values ? `${key} ${values.text}` : key,
  useLocale: () => reads.locale,
}));

vi.mock("@norish/shared-react/offline/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/offline/react")>()),
  useConnectivity: () => ({ isOffline: reads.offline }),
}));

vi.mock("@/features/library/components/filters", () => ({ Filters: () => null }));

// A fake server: the list is the Library's recipes whose title holds the applied text.
vi.mock("@norish/shared-react/recipes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@norish/shared-react/recipes")>();

  return {
    ...actual,
    useImportRecipe: () => ({ importRecipe: vi.fn() }),
    useLibraryList: () => {
      const text = actual.useLibraryFilters((state) => state.filters.rawInput).toLowerCase();

      return {
        recipes: reads.library
          .filter((name) => name.toLowerCase().includes(text))
          .map((name) => ({ name })),
      };
    },
    useLibrarySuggestions: () => ({ data: reads.names }),
  };
});

function Results() {
  const { recipes } = useLibraryList();

  return (
    <ul aria-label="results">
      {recipes.map((recipe) => (
        <li key={recipe.name}>{recipe.name}</li>
      ))}
    </ul>
  );
}

const shown = () => screen.queryAllByRole("listitem").map((item) => item.textContent);

const page = () => (
  <LibraryFiltersProvider initial={DEFAULT_PERSISTED_RECIPE_FILTERS}>
    <SearchInput completions />
    <Results />
  </LibraryFiltersProvider>
);

function renderSearch() {
  const view = render(page());

  return { field: screen.getByRole("textbox"), rerender: () => view.rerender(page()) };
}

const ghost = () => screen.queryByTestId("search-ghost");
const completions = () => screen.queryByRole("group", { name: "label" });

describe("Library search Completions", () => {
  beforeEach(() => {
    reads.offline = false;
    reads.locale = "en";
    reads.library = ["Chicken tikka masala", "Aloo tikki"];
    reads.names = { ingredients: [], tags: [], categories: [] };
  });

  it("shows the ghost text, hidden from screen readers, and → at the end searches the fill", async () => {
    const user = userEvent.setup();
    const { field } = renderSearch();

    await user.type(field, "tik");
    await waitFor(() => expect(shown()).toEqual(["Chicken tikka masala", "Aloo tikki"]));
    expect(ghost()).toHaveAttribute("aria-hidden", "true");
    expect(ghost()).toHaveTextContent("ka masala→");

    await user.keyboard("{ArrowRight}");
    expect(field).toHaveValue("tikka masala");
    await waitFor(() => expect(shown()).toEqual(["Chicken tikka masala"]));
  });

  it("offers nothing offline, from the cached reads either", async () => {
    reads.offline = true;
    const user = userEvent.setup();
    const { field } = renderSearch();

    await user.type(field, "tik");
    expect(ghost()).not.toBeInTheDocument();
    expect(completions()).not.toBeInTheDocument();
  });

  it("shows no ghost and leaves → alone when the caret is not at the end", async () => {
    const user = userEvent.setup();
    const { field } = renderSearch();

    await user.type(field, "tik{ArrowLeft}");
    expect(ghost()).not.toBeInTheDocument();

    await user.keyboard("{ArrowRight}");
    expect(field).toHaveValue("tik");
  });

  it("shows no ghost and leaves → alone while text is selected", async () => {
    const user = userEvent.setup();
    const { field } = renderSearch();

    await user.type(field, "tik");
    await user.keyboard("{Shift>}{ArrowLeft}{/Shift}");
    expect(ghost()).not.toBeInTheDocument();

    await user.keyboard("{ArrowRight}");
    expect(field).toHaveValue("tik");
  });

  it.each(["altKey", "ctrlKey", "metaKey"])("leaves → alone with %s held", async (modifier) => {
    const user = userEvent.setup();
    const { field } = renderSearch();

    await user.type(field, "tik");
    fireEvent.keyDown(field, { key: "ArrowRight", [modifier]: true });
    expect(field).toHaveValue("tik");
  });

  it("hides the ghost when the field resizes until it no longer fits", async () => {
    const resized: Array<() => void> = [];

    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          resized.push(callback);
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
    const user = userEvent.setup();
    const { field } = renderSearch();

    await user.type(field, "tik");
    expect(ghost()).toBeVisible();

    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(500);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200);
    act(() => resized.forEach((callback) => callback()));
    expect(ghost()).not.toBeVisible();

    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe("text too long to fit with its ghost", () => {
    beforeEach(() => {
      const overflows = (element: HTMLElement) => element.dataset.testid === "search-ghost";

      vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (
        this: HTMLElement
      ) {
        return overflows(this) ? 500 : 0;
      });
      vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (
        this: HTMLElement
      ) {
        return overflows(this) ? 200 : 0;
      });
    });

    afterEach(() => vi.restoreAllMocks());

    it("hides the ghost, and → does not take it", async () => {
      const user = userEvent.setup();
      const { field } = renderSearch();

      await user.type(field, "tik");
      expect(ghost()).not.toBeVisible();

      await user.keyboard("{ArrowRight}");
      expect(field).toHaveValue("tik");
    });
  });

  it("shows nothing while text is being composed, and → does not accept it", async () => {
    const user = userEvent.setup();
    const { field } = renderSearch();

    await user.type(field, "tik");
    fireEvent.compositionStart(field);
    expect(ghost()).not.toBeInTheDocument();
    expect(completions()).not.toBeInTheDocument();

    fireEvent.keyDown(field, { key: "ArrowRight", isComposing: true });
    expect(field).toHaveValue("tik");

    fireEvent.compositionEnd(field);
    expect(ghost()).toBeInTheDocument();
  });

  it("right to left, ← accepts with a ← hint and → keeps its meaning", async () => {
    reads.locale = "ar";
    reads.library = ["دجاج تيكا"];
    const user = userEvent.setup();
    const { field } = renderSearch();

    await user.type(field, "دجا");
    expect(ghost()).toHaveTextContent("ج تيكا←");

    await user.keyboard("{ArrowRight}");
    expect(field).toHaveValue("دجا");

    await user.keyboard("{End}{ArrowLeft}");
    expect(field).toHaveValue("دجاج تيكا");
  });

  describe("text running against the field's direction", () => {
    const run = async (locale: string, title: string, typed: string) => {
      reads.locale = locale;
      reads.library = [title];
      const user = userEvent.setup();
      const { field } = renderSearch();

      await user.type(field, typed);
      await waitFor(() => expect(shown()).toEqual([title]));

      return { user, field };
    };

    it("shows no ghost and leaves the accept key alone for Latin text in a right-to-left field", async () => {
      const { user, field } = await run("ar", "tikka masala", "tik");

      expect(ghost()).not.toBeInTheDocument();
      await user.keyboard("{ArrowLeft}");
      expect(field).toHaveValue("tik");
      expect(completions()).toBeInTheDocument();
    });

    it("shows no ghost and leaves the accept key alone for Arabic text in a left-to-right field", async () => {
      const { user, field } = await run("en", "دجاج تيكا", "دجا");

      expect(ghost()).not.toBeInTheDocument();
      await user.keyboard("{ArrowRight}");
      expect(field).toHaveValue("دجا");
      expect(completions()).toBeInTheDocument();
    });
  });

  it("Tab moves focus to the Completions and Enter keeps the typed text", async () => {
    const user = userEvent.setup();
    const { field } = renderSearch();

    await user.type(field, "tik{Enter}");
    expect(field).toHaveValue("tik");

    await user.tab();
    expect(screen.getByRole("button", { name: "fill tikka masala" })).toHaveFocus();
    expect(field).toHaveValue("tik");
  });

  it("a Completion fills the text, returns focus and searches as if typed; a tag stays text", async () => {
    reads.library = ["Chicken tikka", "Aloo tikki"];
    reads.names = { ingredients: [], tags: ["Tikka"], categories: [] };
    const user = userEvent.setup();
    const { field } = renderSearch();

    await user.type(field, "tik");
    await user.click(screen.getByRole("button", { name: "fill tikka" }));

    expect(field).toHaveValue("tikka");
    expect(field).toHaveFocus();
    await waitFor(() => expect(shown()).toEqual(["Chicken tikka"]));
  });

  describe("a Completion shows only while it matches the text in the field", () => {
    it("drops one an answer for an older text brings late", async () => {
      reads.library = [];
      const user = userEvent.setup();
      const { field, rerender } = renderSearch();

      await user.type(field, "tiko");
      expect(completions()).not.toBeInTheDocument();

      // The names read still answers for "tik", arriving after "tiko" was typed.
      reads.names = { ingredients: [], tags: ["Tikka"], categories: [] };
      rerender();
      expect(completions()).not.toBeInTheDocument();
      expect(ghost()).not.toBeInTheDocument();
    });

    it("follows a paste", async () => {
      const user = userEvent.setup();
      const { field } = renderSearch();

      await user.type(field, "ti");
      await user.paste("k");
      expect(ghost()).toHaveTextContent("ka masala");

      await user.paste("o");
      expect(completions()).not.toBeInTheDocument();
      expect(ghost()).not.toBeInTheDocument();
    });

    it("clears with the text", async () => {
      const user = userEvent.setup();
      const { field } = renderSearch();

      await user.type(field, "tik");
      await user.click(screen.getByRole("button", { name: "clearSearch" }));

      expect(field).toHaveValue("");
      expect(completions()).not.toBeInTheDocument();
      expect(ghost()).not.toBeInTheDocument();
    });
  });
});
