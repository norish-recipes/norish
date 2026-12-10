// @vitest-environment jsdom
import type { Drop } from "@/components/drag-list/resolve-drop";
import type { ReactNode } from "react";
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ArrangeDraft } from "@norish/shared-react/reader";
import type { RecipeSection } from "@norish/shared/contracts/zod/device-preferences";
import { arrangedSections } from "@norish/shared-react/reader";
import {
  DEFAULT_SECTION_ORDER,
  DEVICE_PREFERENCE_DEFAULTS,
  RECIPE_SECTIONS,
} from "@norish/shared/contracts/zod/device-preferences";

type Children = { children?: ReactNode };
type Item = { section: RecipeSection };

const held = vi.hoisted(() => ({
  begin: vi.fn(),
  cancel: vi.fn(),
  save: vi.fn(),
  back: vi.fn(),
  list: {} as { onDrop: (drop: Drop<never, Item>) => boolean },
  focused: true,
  initial: null as unknown as ArrangeDraft,
}));

vi.mock("react-native", async () => {
  const { createElement } = await import("react");

  return {
    Text: ({ children }: Children) => createElement("span", null, children),
    View: ({ children, testID }: Children & { testID?: string }) =>
      createElement("div", { "data-testid": testID }, children),
  };
});
vi.mock("react-intl", () => ({
  useIntl: () => ({
    formatMessage: ({ id }: { id: string }, values?: { name: string }) =>
      values ? `${id} ${values.name}` : id,
  }),
}));
vi.mock("expo-router", () => ({
  useRouter: () => ({ back: held.back }),
  useIsFocused: () => held.focused,
}));
vi.mock("@/components/card-slice", () => ({ ItemSlice: ({ children }: Children) => children }));
vi.mock("@/components/drag-list/drag-grip", () => ({
  DragGrip: ({ label, testID }: { label: string; testID: string }) => (
    <i aria-label={label} data-testid={testID} />
  ),
}));
vi.mock("@/components/hint-button", () => ({
  HintButton: ({ testID }: { testID: string }) => <i data-testid={testID} />,
}));
vi.mock("@/components/switch", () => ({
  Switch: ({
    isSelected,
    testID,
    onSelectedChange,
  }: {
    isSelected: boolean;
    testID: string;
    onSelectedChange: (selected: boolean) => void;
  }) => (
    <button
      aria-checked={isSelected}
      data-testid={testID}
      role="switch"
      onClick={() => onSelectedChange(!isSelected)}
    />
  ),
}));
vi.mock("@/components/segmented", () => ({
  Segmented: ({
    segments,
    value,
    onChange,
  }: {
    segments: { value: string; testID: string }[];
    value: string;
    onChange: (value: string) => void;
  }) =>
    segments.map((segment) => (
      <button
        key={segment.value}
        aria-pressed={segment.value === value}
        data-testid={segment.testID}
        onClick={() => onChange(segment.value)}
      />
    )),
}));
vi.mock("@/components/sheet", () => ({ useSheetScrollEnd: () => ({}) }));
vi.mock("../components/recipe-sheet-gate", () => ({
  RecipeSheetGate: ({
    actions,
    children,
  }: Children & {
    actions: {
      confirm: { onPress: () => void };
      secondary: { onPress: () => void }[];
    };
  }) => (
    <div>
      <button data-testid="save" onClick={actions.confirm.onPress} />
      <button data-testid="reset" onClick={actions.secondary[0]?.onPress} />
      {children}
    </div>
  ),
}));
vi.mock("@/components/drag-list/drag-list", () => ({
  DragList: (
    props: typeof held.list & {
      rows: { key: string; value: Item }[];
      renderItem: (item: Item) => ReactNode;
      ListFooterComponent: ReactNode;
    }
  ) => {
    Object.assign(held.list, props);

    return (
      <div data-testid="arrange-list">
        {props.rows.map((row) => (
          <div key={row.key}>{props.renderItem(row.value)}</div>
        ))}
        {props.ListFooterComponent}
      </div>
    );
  },
}));
vi.mock("@norish/shared-react/reader", async (importActual) => ({
  ...(await importActual<object>()),
  // The draft over the stored choices, as the real hook holds it; Save and the rest are observed.
  useArrangeDraft: () => {
    const [draft, setDraft] = useState(held.initial);
    const list = arrangedSections("phone", draft.sectionOrder, []).flat();
    const withList = (next: RecipeSection[]) =>
      setDraft({ ...draft, sectionOrder: { ...draft.sectionOrder, list: next } });

    return {
      loaded: true,
      columns: [list],
      hiddenItems: draft.hiddenItems,
      recipePageColor: draft.recipePageColor,
      begin: held.begin,
      cancel: held.cancel,
      save: held.save,
      moveTo: (section: RecipeSection, _column: number, index: number) => {
        const rest = list.filter((name) => name !== section);

        withList([...rest.slice(0, index), section, ...rest.slice(index)]);
      },
      setShown: (section: RecipeSection, shown: boolean) =>
        setDraft({
          ...draft,
          hiddenItems: shown
            ? draft.hiddenItems.filter((item) => item !== section)
            : [...draft.hiddenItems, section],
        }),
      setColor: (recipePageColor: ArrangeDraft["recipePageColor"]) =>
        setDraft({ ...draft, recipePageColor }),
      reset: () =>
        setDraft({
          ...draft,
          sectionOrder: DEFAULT_SECTION_ORDER,
          hiddenItems: draft.hiddenItems.filter(
            (item) => !RECIPE_SECTIONS.some((section) => section === item)
          ),
        }),
    };
  },
}));

const { RecipeArrangeScreen } = await import("../screens/recipe-arrange-screen");

const names = () =>
  screen
    .getAllByTestId(/^arrange-row-/)
    .map((row) => row.dataset.testid?.slice("arrange-row-".length));
const shown = (section: string) =>
  screen.getByTestId(`arrange-show-${section}`).getAttribute("aria-checked");

describe("the Arrange page sheet", () => {
  beforeEach(() => {
    held.initial = {
      sectionOrder: DEVICE_PREFERENCE_DEFAULTS.sectionOrder,
      hiddenItems: ["notes", "favorites"],
      recipePageColor: "dish",
    };
    held.focused = true;
    for (const fn of [held.begin, held.cancel, held.save, held.back]) fn.mockReset();
    held.save.mockResolvedValue(true);
  });
  afterEach(cleanup);

  it("lists every section in the draft's order, hidden ones in place with their switch off", () => {
    render(<RecipeArrangeScreen />);

    expect(names()).toEqual([
      "ingredients",
      "steps",
      "notes",
      "rating",
      "cookbooks",
      "nutrition",
      "provenance",
      "source",
    ]);
    expect(shown("notes")).toBe("false");
    expect(shown("steps")).toBe("true");
    expect(screen.getByTestId("arrange-rating-hint")).toBeTruthy();
    expect(screen.getByTestId("arrange-grip-notes").getAttribute("aria-label")).toBe(
      "recipes.arrange.drag recipes.arrange.sections.notes"
    );
  });

  it("starts a draft when it opens and drops it when it closes", () => {
    const { unmount } = render(<RecipeArrangeScreen />);

    expect(held.begin).toHaveBeenCalledTimes(1);
    expect(held.cancel).not.toHaveBeenCalled();
    unmount();
    expect(held.cancel).toHaveBeenCalledTimes(1);
  });

  it("drops the draft when a screen covers the sheet and begins it again on return", () => {
    const { rerender } = render(<RecipeArrangeScreen />);

    held.focused = false;
    rerender(<RecipeArrangeScreen />);
    expect(held.cancel).toHaveBeenCalledTimes(1);
    held.focused = true;
    rerender(<RecipeArrangeScreen />);
    expect(held.begin).toHaveBeenCalledTimes(2);
  });

  it("writes a switch to the draft, not to the stored choices", () => {
    render(<RecipeArrangeScreen />);
    fireEvent.click(screen.getByTestId("arrange-show-notes"));
    fireEvent.click(screen.getByTestId("arrange-show-steps"));

    expect(shown("notes")).toBe("true");
    expect(shown("steps")).toBe("false");
    expect(held.save).not.toHaveBeenCalled();
  });

  it("moves the dropped section to where it landed", () => {
    render(<RecipeArrangeScreen />);
    act(() => {
      held.list.onDrop({
        item: { section: "nutrition", hidden: false, edge: { top: false, bottom: false } },
        rows: [
          { kind: "item", key: "nutrition" },
          { kind: "item", key: "ingredients" },
        ],
      } as unknown as Drop<never, Item>);
    });

    expect(names().slice(0, 3)).toEqual(["nutrition", "ingredients", "steps"]);
  });

  it("picks the page colour in the draft", () => {
    render(<RecipeArrangeScreen />);
    fireEvent.click(screen.getByTestId("arrange-color-theme"));

    expect(screen.getByTestId("arrange-color-theme").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("arrange-color-dish").getAttribute("aria-pressed")).toBe("false");
  });

  it("resets to the default order with every section shown", () => {
    held.initial = {
      ...held.initial,
      sectionOrder: { ...held.initial.sectionOrder, list: ["source", "steps"] },
    };
    render(<RecipeArrangeScreen />);
    expect(names()[0]).toBe("source");
    fireEvent.click(screen.getByTestId("reset"));

    expect(names()[0]).toBe("ingredients");
    expect(shown("notes")).toBe("true");
  });

  it("saves through the hook and closes", async () => {
    render(<RecipeArrangeScreen />);
    await act(async () => fireEvent.click(screen.getByTestId("save")));

    expect(held.save).toHaveBeenCalledTimes(1);
    expect(held.back).toHaveBeenCalledTimes(1);
  });

  it("stays open with the draft when the Save is refused", async () => {
    held.save.mockResolvedValue(false);
    render(<RecipeArrangeScreen />);
    fireEvent.click(screen.getByTestId("arrange-show-notes"));
    await act(async () => fireEvent.click(screen.getByTestId("save")));

    expect(held.back).not.toHaveBeenCalled();
    expect(held.cancel).not.toHaveBeenCalled();
    expect(shown("notes")).toBe("true");
  });
});
