// @vitest-environment jsdom
import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { alert } from "../../../../__tests__/mocks/content-setup";

const held = vi.hoisted(() => ({
  picker: {} as Record<string, unknown>,
  pick: vi.fn(),
  type: vi.fn(),
  offline: false,
}));

vi.mock("@norish/shared-react/offline/react", () => ({
  useConnectivity: () => ({ isOffline: held.offline }),
}));
vi.mock("@/components/icon-button", () => ({
  IconButton: ({
    testID,
    disabled,
    onPress,
  }: {
    testID: string;
    disabled?: boolean;
    onPress: () => void;
  }) => <button data-testid={testID} disabled={disabled} onClick={onPress} />,
}));
vi.mock("@/components/slice-row", () => ({ SliceHairline: () => null }));
vi.mock("@/components/card", () => ({
  Card: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  CardRow: ({
    label,
    testID,
    onPress,
  }: {
    label: string;
    testID?: string;
    onPress?: () => void;
  }) => (
    <button data-testid={testID} onClick={onPress}>
      {label}
    </button>
  ),
}));
vi.mock("@norish/shared-react/ingredients", async (importActual) => ({
  ...(await importActual<object>()),
  useIngredientSpellingsQuery: () => undefined,
  useIngredientPicker: (input: { onPick: (option: unknown) => void }) => ({
    term: "",
    picked: null,
    options: [{ id: "s1", name: "Sauces" }],
    hint: null,
    type: held.type,
    pick: (option: unknown) => {
      held.pick(option);
      input.onPick(option);
    },
    ...held.picker,
  }),
}));

const { FoodSpellingsStep } = await import("../components/food-spellings-step");
const { FoodPickerStep } = await import("../components/food-picker-step");

const item = {
  id: "soy",
  name: "Soy sauce",
  hiddenSpellings: 0,
  aliases: [
    { id: "a1", text: "sojasaus", canRemove: true },
    { id: "a2", text: "shoyu", canRemove: false },
  ],
};
const draftOf = (over: Record<string, unknown> = {}) =>
  ({
    addSpelling: vi.fn().mockResolvedValue(true),
    removeSpelling: vi.fn().mockResolvedValue(true),
    setRelocation: vi.fn(),
    hiddenSpellings: 0,
    ...over,
  }) as never;
type Spy = ReturnType<typeof vi.fn>;
const spy = (draft: unknown, name: "addSpelling" | "removeSpelling" | "setRelocation") =>
  (draft as Record<string, Spy>)[name]!;

describe("FoodSpellingsStep", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    held.offline = false;
  });

  it("is a page with Back to the food, and lists the spellings", () => {
    const onBack = vi.fn();

    render(<FoodSpellingsStep draft={draftOf()} item={item as never} onBack={onBack} />);
    expect(screen.getByTestId("food-spellings-sheet").getAttribute("data-back")).toBe("yes");
    fireEvent.click(screen.getByTestId("sheet-back"));
    expect(onBack).toHaveBeenCalled();
    for (const name of ["sojasaus", "shoyu"]) {
      expect(screen.getByTestId(`food-spelling-${name}`)).toBeTruthy();
    }
  });

  it("asks whether a removed spelling names no food, and removes it at once either way", () => {
    const draft = draftOf();

    render(<FoodSpellingsStep draft={draft} item={item as never} onBack={vi.fn()} />);
    fireEvent.click(screen.getByTestId("food-spelling-remove-sojasaus"));

    const buttons = alert.mock.calls[0]?.[2] as { text: string; onPress?: () => void }[];

    buttons[1]?.onPress?.();
    buttons[2]?.onPress?.();
    expect(spy(draft, "removeSpelling").mock.calls).toEqual([
      [item.aliases[0], false],
      [item.aliases[0], true],
    ]);
  });

  it("gives a seeded spelling no minus, and moves one the reader may edit", () => {
    const draft = draftOf();

    render(<FoodSpellingsStep draft={draft} item={item as never} onBack={vi.fn()} />);
    expect(screen.queryByTestId("food-spelling-remove-shoyu")).toBeNull();
    fireEvent.click(screen.getByTestId("food-spelling-sojasaus"));
    expect(spy(draft, "setRelocation")).toHaveBeenCalledWith({
      kind: "move",
      aliasId: "a1",
      text: "sojasaus",
    });
  });

  it("always shows the field, whose button saves the spelling there and clears the field", async () => {
    const draft = draftOf();

    render(<FoodSpellingsStep draft={draft} item={item as never} onBack={vi.fn()} />);
    expect((screen.getByTestId("food-spelling-add") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByTestId("food-spelling-input"), { target: { value: "ketjap" } });
    fireEvent.click(screen.getByTestId("food-spelling-add"));
    expect(spy(draft, "addSpelling")).toHaveBeenCalledWith("ketjap");
    await waitFor(() =>
      expect((screen.getByTestId("food-spelling-input") as HTMLInputElement).value).toBe("")
    );
  });

  it("lists a spelling added here first, so it shows by the field", async () => {
    const draft = draftOf();
    const { rerender } = render(
      <FoodSpellingsStep draft={draft} item={item as never} onBack={vi.fn()} />
    );

    fireEvent.change(screen.getByTestId("food-spelling-input"), { target: { value: "ketjap" } });
    fireEvent.click(screen.getByTestId("food-spelling-add"));
    await waitFor(() =>
      expect((screen.getByTestId("food-spelling-input") as HTMLInputElement).value).toBe("")
    );
    const answered = {
      ...item,
      aliases: [...item.aliases, { id: "a3", text: "ketjap", canRemove: true }],
    };

    rerender(<FoodSpellingsStep draft={draft} item={answered as never} onBack={vi.fn()} />);
    const rows = screen.getAllByTestId(/^food-spelling-(?!remove|input|add)/);

    expect(rows.map((row) => row.getAttribute("data-testid"))).toEqual([
      "food-spelling-ketjap",
      "food-spelling-sojasaus",
      "food-spelling-shoyu",
    ]);
  });

  it("keeps the typed spelling when the server refuses it", async () => {
    const draft = draftOf({ addSpelling: vi.fn().mockResolvedValue(false) });

    render(<FoodSpellingsStep draft={draft} item={item as never} onBack={vi.fn()} />);
    fireEvent.change(screen.getByTestId("food-spelling-input"), { target: { value: "ketjap" } });
    fireEvent.click(screen.getByTestId("food-spelling-add"));
    await waitFor(() => expect(spy(draft, "addSpelling")).toHaveBeenCalled());
    expect((screen.getByTestId("food-spelling-input") as HTMLInputElement).value).toBe("ketjap");
  });

  it("cannot add or remove offline, and says so", () => {
    held.offline = true;
    render(<FoodSpellingsStep draft={draftOf()} item={item as never} onBack={vi.fn()} />);
    fireEvent.change(screen.getByTestId("food-spelling-input"), { target: { value: "ketjap" } });
    expect((screen.getByTestId("food-spelling-add") as HTMLButtonElement).disabled).toBe(true);
    expect(
      (screen.getByTestId("food-spelling-remove-sojasaus") as HTMLButtonElement).disabled
    ).toBe(true);
    expect(screen.getByText("settings.ingredients.offline")).toBeTruthy();
  });
});

describe("FoodPickerStep", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    held.offline = false;
  });

  it.each([
    ["merge", { kind: "merge" }, true],
    ["move", { kind: "move", aliasId: "a1", text: "sojasaus" }, true],
    ["parent", { kind: "parent" }, false],
  ] as const)("offline, a picked %s is blocked: %s", (_name, relocation, blocked) => {
    held.offline = true;
    render(
      <FoodPickerStep
        ingredient={{ id: "soy", name: "Soy" }}
        relocation={relocation}
        onBack={vi.fn()}
        onConfirm={vi.fn()}
      />
    );
    fireEvent.click(screen.getByTestId("food-picker-option"));
    expect((screen.getByTestId("sheet-confirm") as HTMLButtonElement).disabled).toBe(blocked);
    expect(screen.queryByText("settings.ingredients.offline") !== null).toBe(blocked);
  });

  it("applies a pick only once a food is picked", () => {
    const onConfirm = vi.fn();
    const relocation = { kind: "merge" } as const;
    const first = render(
      <FoodPickerStep
        ingredient={{ id: "soy", name: "Soy" }}
        relocation={relocation}
        onBack={vi.fn()}
        onConfirm={onConfirm}
      />
    );

    expect((screen.getByTestId("sheet-confirm") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId("food-picker-option"));
    expect(held.pick).toHaveBeenCalledWith({ id: "s1", name: "Sauces" });
    first.unmount();
  });

  it("offers a new ingredient for a spelling's move", () => {
    const onConfirm = vi.fn();
    const relocation = { kind: "move", aliasId: "a1", text: "sojasaus" } as const;

    render(
      <FoodPickerStep
        ingredient={{ id: "soy", name: "Soy" }}
        relocation={relocation}
        onBack={vi.fn()}
        onConfirm={onConfirm}
      />
    );
    fireEvent.click(screen.getByTestId("food-picker-new"));
    expect(onConfirm).toHaveBeenCalledWith(relocation, { id: null });
  });

  it("says why the list is empty", () => {
    held.picker = { options: [], hint: "searching" };
    render(
      <FoodPickerStep
        ingredient={{ id: "soy", name: "Soy" }}
        relocation={{ kind: "parent" }}
        onBack={vi.fn()}
        onConfirm={vi.fn()}
      />
    );
    expect(screen.getByText("settings.ingredients.pickerSearching")).toBeTruthy();
    held.picker = {};
  });
});
