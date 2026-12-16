import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { pantryStock } from "@norish/shared/lib/pantry";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import type { ToAddFood } from "../types";
import type { ToAddRow } from "../use-pantry-to-add";
import { typedChoice, useFoodChoice } from "../use-food-choice";
import { usePantryAddScreen } from "../use-pantry-add-screen";
import { usePantryField } from "../use-pantry-field";
import { useRowStep } from "../use-row-step";
import { createMockPantryIngredient } from "./test-utils";

const addPantryIngredient = vi.fn();

vi.mock("../use-pantry-suggestions", () => ({
  usePantrySuggestions: () => ({ suggestions: [] }),
}));
vi.mock("../use-pantry-mutations", () => ({
  usePantryMutations: () => ({ addPantryIngredient }),
}));
vi.mock("../../config", () => ({
  useUnitsQuery: () => ({ units: {} }),
  useSpellingRules: () => BASE_SPELLING_RULES,
}));
vi.mock("../../reader/use-today", () => ({ useToday: () => "2026-12-15" }));
vi.mock("../../reader/use-household", () => ({ useHousehold: () => null }));
const readBarcode = vi.fn();

vi.mock("../../trpc", () => ({
  useTRPCClient: () => ({ pantry: { readBarcode: { query: readBarcode } } }),
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("../../offline/optimistic-updates", () => ({
  markHousehold: () => ({}),
  mayRestore: () => true,
}));

const garlic = { ingredientId: "i-garlic", name: "garlic" };
/** The step a food row or a tile's food opens. */
function stepOf(adding: ReturnType<typeof usePantryAddScreen>, from: ToAddRow | ToAddFood) {
  const opened = adding.openStep(from);

  if (!opened || !("step" in opened)) throw new Error("not a row step");

  return opened.step;
}

const screen = () => renderHook(() => usePantryAddScreen([], "en", BASE_SPELLING_RULES)).result;

beforeEach(() => vi.clearAllMocks());

describe("usePantryAddScreen", () => {
  it("puts a tile's food on the list and takes it off again, adding nothing yet", () => {
    const result = screen();

    act(() => result.current.toggle(garlic));
    expect(result.current.list.rows).toMatchObject([{ food: garlic, ...pantryStock({}) }]);
    expect(addPantryIngredient).not.toHaveBeenCalled();

    act(() => result.current.toggle(garlic));
    expect(result.current.list.rows).toEqual([]);
    expect(result.current.canAdd).toBe(false);
  });

  it("gives a food picked while typing the text's amount, and empties the field", () => {
    const result = screen();

    act(() => result.current.field.setDraft("3 gar"));
    expect(stepOf(result.current, garlic).initial.amount).toBe(3);
    act(() => result.current.toggle(garlic));

    expect(result.current.list.rows).toMatchObject([{ food: garlic, amount: 3 }]);
    expect(result.current.field.draft).toBe("");
  });

  it("corrects a row through its step", () => {
    const result = screen();

    act(() => void result.current.finish(stepOf(result.current, garlic), pantryStock({})));
    const row = result.current.list.rows[0]!;

    if (row.status !== "food") throw new Error("not a food row");
    const step = stepOf(result.current, row);

    act(() => void result.current.finish(step, { ...step.initial, expiryDate: "2027-03-03" }));
    expect(result.current.list.rows).toMatchObject([
      { key: row.key, amount: null, expiryDate: "2027-03-03" },
    ]);
  });

  it("keeps a changed name whose text differs, and the same picked food as no change", () => {
    const result = screen();

    act(() => void result.current.list.add("2% milk"));
    const named = () => result.current.list.rows[0]!;
    const opened = () => stepOf(result.current, named());

    act(() => void result.current.finish(opened(), opened().initial, "milk"));
    expect(named()).toMatchObject({ food: "milk", edited: true });
    act(() => void result.current.finish(opened(), opened().initial, garlic));
    act(() => void result.current.finish(opened(), opened().initial, { ...garlic }));
    expect(named()).toMatchObject({ food: garlic });
  });

  it("gives a step the icon its row shows: a name's from the Pantry's food it names", () => {
    const items = [createMockPantryIngredient({ ingredientId: "i-garlic", name: "garlic" })];
    const result = renderHook(() => usePantryAddScreen(items, "en", BASE_SPELLING_RULES)).result;

    act(() => void result.current.list.add("Garlic"));
    const row = result.current.list.rows[0]!;

    if (row.status !== "food") throw new Error("not a food row");
    expect(result.current.iconOf("Garlic")).toBe("i-garlic");
    expect(stepOf(result.current, row).iconId).toBe("i-garlic");
    expect(stepOf(result.current, "butter").iconId).toBeNull();
  });

  it("asks the server for the icons of offered and picked foods only, never a name's", () => {
    const items = [createMockPantryIngredient({ ingredientId: "i-milk", name: "milk" })];
    const result = renderHook(() => usePantryAddScreen(items, "en", BASE_SPELLING_RULES)).result;

    act(() => {
      result.current.list.add("milk");
      result.current.list.add(garlic);
    });
    expect(result.current.iconOf("milk")).toBe("i-milk");
    expect(result.current.askedIcons(["i-onion"], { food: "milk" }, { food: garlic })).toEqual([
      "i-onion",
      "i-garlic",
      "i-garlic",
    ]);
  });

  it.each(["row", "tile"] as const)(
    "opens a spoken row through its %s as the member's: no later reading replaces it",
    (from) => {
      const result = screen();
      let group = "";

      act(() => void (group = result.current.list.startGroup()));
      act(() => result.current.list.replaceGroup(group, [{ food: "garlic", amount: 1 }]));
      const row = result.current.list.rows[0]!;
      let opened: ReturnType<typeof result.current.openStep> | undefined;

      act(() => void (opened = result.current.openStep(from === "row" ? row : garlic)));
      expect(opened).toMatchObject({ step: { row: { key: row.key } } });
      act(() => result.current.list.replaceGroup(group, [{ food: "garlic", amount: 5 }]));
      expect(result.current.list.rows).toMatchObject([{ key: row.key, amount: 1 }]);
    }
  );

  it("opens no step for a row no longer on the list", () => {
    const result = screen();

    act(() => void result.current.list.add("milk"));
    const row = result.current.list.rows[0]!;

    act(() => result.current.list.remove(row.key));
    expect(result.current.openStep(row)).toBeNull();
  });

  it("opens a scanned row by its key", () => {
    const result = screen();

    readBarcode.mockReturnValue(new Promise(() => {}));
    act(() => void result.current.list.scan("96385074"));
    const row = result.current.list.rows[0]!;

    expect(result.current.openStep(row)).toEqual({ scan: row.key });
  });

  it("adds a row's step as a new row where the row went while it was open", () => {
    const result = screen();

    act(() => void result.current.list.add("garlic"));
    const row = result.current.list.rows[0]!;
    const opened = result.current.openStep(row);

    if (!("step" in opened)) throw new Error("not a row step");
    act(() => result.current.list.remove(row.key));
    let edited = true;

    act(() => void (edited = result.current.list.edit(row.key, { amount: 2 })));
    expect(edited).toBe(false);
    act(() => void result.current.finish(opened.step, { ...opened.step.initial, amount: 3 }));
    expect(result.current.list.rows).toMatchObject([{ food: "garlic", amount: 3 }]);
  });

  it("opens the row of a food already on the list, with what is typed applied", () => {
    const result = screen();

    act(() => result.current.toggle(garlic));
    const { key } = result.current.list.rows[0]!;

    expect(stepOf(result.current, garlic).row?.key).toBe(key);

    act(() => result.current.field.setDraft("3 gar"));
    const step = stepOf(result.current, garlic);

    expect(step).toMatchObject({ row: { key }, initial: { amount: 3 } });
    act(() => void result.current.finish(step, step.initial));
    expect(result.current.list.rows).toMatchObject([{ key, amount: 3 }]);
    expect(result.current.list.rows).toHaveLength(1);
    expect(result.current.field.draft).toBe("");
  });

  it("changes a spoken row's food, keeping its stock, and no later reading replaces it", () => {
    const result = screen();
    const said = { food: "milk best before friday", amount: 2, expiryDate: "2026-12-18" };
    let group = "";

    act(() => void (group = result.current.list.startGroup()));
    act(() => result.current.list.replaceGroup(group, [said]));
    const row = result.current.list.rows[0]!;

    if (row.status !== "food") throw new Error("not a food row");
    const step = stepOf(result.current, row);

    // Back without Done is no call at all; Done with the shorter name keeps the rest.
    act(() => void result.current.finish(step, step.initial, "milk"));
    const changed = { key: row.key, food: "milk", amount: 2, expiryDate: "2026-12-18" };

    expect(result.current.list.rows).toMatchObject([changed]);
    act(() => result.current.list.replaceGroup(group, [said], true));
    act(() => result.current.list.replaceGroup(group, [{ ...said, amount: 3 }]));
    expect(result.current.list.rows).toMatchObject([changed]);
  });

  it("starts the food field at a given name", () => {
    const { result } = renderHook(() => usePantryField([], "en", BASE_SPELLING_RULES, "milk"));

    expect(result.current.draft).toBe("milk");
  });

  it("keeps a typed text when a row opened from the list is corrected", () => {
    const result = screen();

    act(() => result.current.toggle(garlic));
    const row = result.current.list.rows[0]!;

    if (row.status !== "food") throw new Error("not a food row");
    act(() => result.current.field.setDraft("milk"));
    const step = stepOf(result.current, row);

    act(() => void result.current.finish(step, { ...step.initial, amount: 2 }));
    expect(result.current.list.rows).toMatchObject([{ key: row.key, amount: 2 }]);
    expect(result.current.field.draft).toBe("milk");
  });

  it("adds the list and the typed text together", () => {
    const result = screen();

    act(() => result.current.toggle(garlic));
    act(() => result.current.field.setDraft("2 saffron"));
    act(() => void result.current.add([]));

    expect(addPantryIngredient.mock.calls.map(([food]) => food)).toEqual([garlic, "saffron"]);
    expect(result.current.list.rows).toEqual([]);
    expect(result.current.field.draft).toBe("");
  });

  it("keeps a typed text it can't add, and says something was left", () => {
    const result = screen();
    let answer: unknown;

    act(() => result.current.toggle(garlic));
    act(() => result.current.field.setDraft("g"));
    act(() => void (answer = result.current.add([])));

    expect(addPantryIngredient.mock.calls.map(([food]) => food)).toEqual([garlic]);
    expect(result.current.field.draft).toBe("g");
    expect(answer).toEqual({ left: true });
  });

  it("has nothing to add while the list and the field are empty", () => {
    const result = screen();
    let answer: unknown;

    act(() => void (answer = result.current.add([])));
    expect(answer).toBeNull();
    expect(addPantryIngredient).not.toHaveBeenCalled();
  });

  describe("scanning", () => {
    const MILK = "8718907412308";
    const BUTTER = "5410188031300";
    const milk = { ingredientId: "i-milk", name: "milk" };
    const answer = (food: unknown, amount: number | null = null, unit: string | null = null) =>
      readBarcode.mockResolvedValueOnce({ food, amount, unit });

    it("with Add multiple on, puts each code on the list and holds none", async () => {
      answer(milk, 1, "l");
      answer(null);
      const result = screen();

      act(
        () =>
          void expect(result.current.scanned([MILK, BUTTER], true)).toEqual({
            held: null,
            counted: 2,
          })
      );
      await act(async () => {});
      expect(result.current.list.held).toBeNull();
      expect(result.current.list.rows).toMatchObject([
        { status: "food", food: milk, amount: 1, unit: "l" },
        { status: "asking", code: BUTTER },
      ]);
      expect(result.current.list.packs).toBe(2);
    });

    it("counts a pack in view once for as long as the screen is open", async () => {
      answer(milk, 1, "l");
      const result = screen();

      act(() => void result.current.scanned([MILK], true));
      act(() => void expect(result.current.scanned([MILK, "no code"], true).counted).toBe(0));
      await act(async () => {});
      expect(result.current.list.rows).toMatchObject([{ code: MILK, scans: 1 }]);
      expect(readBarcode).toHaveBeenCalledOnce();
    });

    it("with Add multiple off, holds the first code for its step, and Done puts it on the list", async () => {
      answer(milk, 1, "l");
      const result = screen();
      let key: string | null = null;

      act(() => void (key = result.current.scanned([MILK, BUTTER], false).held));
      expect(key).toBe(result.current.list.held?.key);
      expect(result.current.list.rows).toEqual([]);
      expect(result.current.scanStep(key!)).toMatchObject({ scan: { looking: true }, food: null });
      await act(async () => {});
      const step = result.current.scanStep(key!)!;

      expect(step).toMatchObject({
        food: milk,
        scan: { held: true, looking: false, size: { amount: 1, unit: "l" } },
      });
      act(() => void result.current.finish(step, { ...step.initial, expiryDate: "2027-01-02" }));
      expect(result.current.list.held).toBeNull();
      expect(result.current.list.rows).toMatchObject([
        { food: milk, code: MILK, amount: 1, expiryDate: "2027-01-02" },
      ]);
    });

    it("asks for a code with no food, and Done needs one", async () => {
      answer(null);
      const result = screen();

      act(() => void result.current.scanned([BUTTER], true));
      await act(async () => {});
      const step = result.current.scanStep(result.current.list.rows[0]!.key)!;

      expect(step).toMatchObject({ food: null, scan: { held: false, code: BUTTER } });
      act(() => void expect(result.current.finish(step, step.initial)).toBe(false));
      act(() => void result.current.finish(step, step.initial, "butter"));
      expect(result.current.list.rows).toMatchObject([{ status: "food", food: "butter" }]);
    });

    it("changes a scanned row's food, keeping its code, to a name whose text differs", async () => {
      answer({ name: "butter" }, 250, "g");
      const result = screen();

      act(() => void result.current.scanned([MILK], true));
      await act(async () => {});
      const { key } = result.current.list.rows[0]!;
      const step = () => result.current.scanStep(key)!;

      act(() => void result.current.finish(step(), step().initial, "Butter"));
      expect(result.current.list.rows).toMatchObject([{ food: "Butter" }]);
      act(() => void result.current.finish(step(), step().initial, milk));
      expect(result.current.list.rows).toMatchObject([
        { key, code: MILK, food: milk, amount: 250, unit: "g", typed: false },
      ]);
    });

    it("has no step for a row that went", async () => {
      answer(null);
      const result = screen();

      act(() => void result.current.scanned([BUTTER], true));
      const { key } = result.current.list.rows[0]!;

      act(() => result.current.list.remove(key));
      expect(result.current.scanStep(key)).toBeNull();
    });

    it("has each scan's result said once: a second pack, and a held scan", async () => {
      answer(milk, 1, "l");
      answer(null);
      let now = 0;
      const clock = vi.spyOn(Date, "now").mockImplementation(() => now);
      const result = screen();

      onTestFinished(() => clock.mockRestore());
      act(() => void result.current.scanned([MILK], true));
      expect(result.current.scanResults).toEqual([]);
      await act(async () => {});
      expect(result.current.scanResults.map(({ name }) => name)).toEqual(["milk"]);
      now = 5_000;
      act(() => void result.current.scanned([MILK], true));
      act(() => void result.current.scanned([BUTTER], false));
      await act(async () => {});
      expect(result.current.scanResults.map(({ name }) => name)).toEqual(["milk", "milk", null]);
    });
  });
});

describe("typedChoice", () => {
  it("takes a typed name as the food, and nothing where it names none", () => {
    expect(typedChoice(" oat milk ")).toBe("oat milk");
    expect(typedChoice("  ")).toBeNull();
    expect(typedChoice("2")).toBeNull();
  });
});

describe("useFoodChoice", () => {
  it("asks the server nothing for a row's name until the member changes it", () => {
    const { result } = renderHook(() =>
      useFoodChoice([], "en", "milk best", () => {}, "milk best")
    );

    expect(result.current.field.draft).toBe("milk best");
    expect(result.current.field.typed).toBe("");
    act(() => result.current.type("milk"));
    expect(result.current.field.typed).toBe("milk");
  });
});

describe("useRowStep", () => {
  const stepOf = (food: string | null) => ({
    household: undefined,
    food,
    iconId: null,
    initial: pantryStock({ amount: 2 }),
    row: { key: "r1", held: pantryStock({ amount: 2 }) },
  });

  it("starts Change at a typed name, and hands Done the chosen food", () => {
    const finish = vi.fn(() => true);
    const { result } = renderHook(() => useRowStep(stepOf("milk best before"), finish));

    expect(result.current.changing).toBe(false);
    act(() => result.current.change());
    expect(result.current).toMatchObject({ changing: true, first: "milk best before" });
    act(() => result.current.choose("milk"));
    expect(result.current.done(pantryStock({ amount: 2 }))).toBe(true);
    expect(finish).toHaveBeenCalledWith(pantryStock({ amount: 2 }), "milk");
  });

  it("asks a scan with no food for one, and Done does nothing until it is chosen", () => {
    const finish = vi.fn(() => true);
    const scan = { code: "5449000000996", held: false, looking: false, size: null };
    const { result } = renderHook(() => useRowStep({ ...stepOf(null), scan }, finish));

    expect(result.current).toMatchObject({ changing: true, first: "", scan });
    expect(result.current.done(pantryStock({}))).toBe(false);
    expect(finish).not.toHaveBeenCalled();
  });
});
